-- Migration 046: Buyers create forward-purchase agreements with selected farmers.
--
-- Buyer agreements reuse public.buyback_agreements, so they get the same lifecycle
-- and safeguards as supplier buy-back agreements (migrations 008, 027, 042, 043):
--   pending  -> farmer accepts (active) or rejects (rejected); offering party may withdraw (cancelled)
--   active   -> offering party marks fulfilled; cancellation goes through admin review
-- In that table, supplier_id is "the party who made the offer". This migration records
-- whether that party is a supplier or a buyer, and validates who can create what.

-- 1. Who made the offer -------------------------------------------------------
ALTER TABLE public.buyback_agreements
  ADD COLUMN IF NOT EXISTS initiator_role TEXT NOT NULL DEFAULT 'supplier';

ALTER TABLE public.buyback_agreements
  DROP CONSTRAINT IF EXISTS buyback_agreements_initiator_role_check;
ALTER TABLE public.buyback_agreements
  ADD CONSTRAINT buyback_agreements_initiator_role_check
  CHECK (initiator_role IN ('supplier', 'buyer'));

-- Backfill from the offering party's account role
UPDATE public.buyback_agreements a
SET initiator_role = 'buyer'
FROM public.profiles p
WHERE p.id = a.supplier_id AND p.role = 'buyer' AND a.initiator_role <> 'buyer';

CREATE INDEX IF NOT EXISTS idx_buyback_agreements_initiator
  ON public.buyback_agreements (initiator_role, supplier_id, created_at DESC);

-- 2. Validate new agreements ---------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_agreement_parties()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_offer_role TEXT;
BEGIN
  SELECT role INTO v_offer_role FROM public.profiles WHERE id = NEW.supplier_id;

  IF v_offer_role NOT IN ('supplier', 'buyer') THEN
    RAISE EXCEPTION 'Only supplier and buyer accounts can offer agreements to farmers.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = NEW.farmer_id AND role = 'farmer'
  ) THEN
    RAISE EXCEPTION 'Agreements can only be offered to farmer accounts.'
      USING ERRCODE = '22023';
  END IF;

  IF NEW.supplier_id = NEW.farmer_id THEN
    RAISE EXCEPTION 'You cannot create an agreement with yourself.'
      USING ERRCODE = '22023';
  END IF;

  -- The role always comes from the account, never from the client
  NEW.initiator_role := v_offer_role;

  IF v_offer_role = 'buyer' THEN
    IF NEW.program_id IS NOT NULL THEN
      RAISE EXCEPTION 'Buyer agreements cannot be linked to a supplier buy-back project.'
        USING ERRCODE = '22023';
    END IF;

    IF NEW.target_quantity IS NULL OR NEW.target_quantity <= 0 OR NEW.target_quantity > 100000 THEN
      RAISE EXCEPTION 'Quantity must be between 0.01 and 100,000.'
        USING ERRCODE = '22023';
    END IF;

    IF NEW.agreed_price IS NULL OR NEW.agreed_price <= 0 OR NEW.agreed_price > 1000000 THEN
      RAISE EXCEPTION 'Price must be between 0.01 and 1,000,000 LKR.'
        USING ERRCODE = '22023';
    END IF;

    IF NEW.deadline IS NOT NULL AND NEW.deadline < CURRENT_DATE THEN
      RAISE EXCEPTION 'The delivery date cannot be in the past.'
        USING ERRCODE = '22023';
    END IF;

    IF NEW.notes IS NOT NULL AND char_length(NEW.notes) > 400 THEN
      RAISE EXCEPTION 'Notes must be 400 characters or fewer.'
        USING ERRCODE = '22023';
    END IF;

    -- Buyer agreements start as an offer awaiting the farmer
    NEW.status := 'pending';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_agreement_parties ON public.buyback_agreements;
CREATE TRIGGER trg_validate_agreement_parties
  BEFORE INSERT ON public.buyback_agreements
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_agreement_parties();

-- The offering party / role cannot be changed afterwards
CREATE OR REPLACE FUNCTION public.lock_agreement_initiator()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.initiator_role IS DISTINCT FROM OLD.initiator_role THEN
    RAISE EXCEPTION 'The agreement initiator cannot be changed.'
      USING ERRCODE = '22023';
  END IF;

  -- Terms of a buyer agreement are fixed once sent (supplier project agreements
  -- are already locked by migration 043)
  IF OLD.initiator_role = 'buyer' AND (
       NEW.supplier_id IS DISTINCT FROM OLD.supplier_id
       OR NEW.farmer_id IS DISTINCT FROM OLD.farmer_id
       OR NEW.crop_name IS DISTINCT FROM OLD.crop_name
       OR NEW.target_quantity IS DISTINCT FROM OLD.target_quantity
       OR NEW.unit IS DISTINCT FROM OLD.unit
       OR NEW.agreed_price IS DISTINCT FROM OLD.agreed_price
       OR NEW.deadline IS DISTINCT FROM OLD.deadline
     ) THEN
    RAISE EXCEPTION 'The terms of an agreement cannot be changed after it is sent.'
      USING ERRCODE = '22023';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lock_agreement_initiator ON public.buyback_agreements;
CREATE TRIGGER trg_lock_agreement_initiator
  BEFORE UPDATE ON public.buyback_agreements
  FOR EACH ROW
  EXECUTE FUNCTION public.lock_agreement_initiator();

-- 3. Insert policy: any supplier or buyer can offer, but only as themselves ----
DROP POLICY IF EXISTS "Supplier creates buyback agreement" ON public.buyback_agreements;
DROP POLICY IF EXISTS "Supplier or buyer creates agreement" ON public.buyback_agreements;
CREATE POLICY "Supplier or buyer creates agreement"
  ON public.buyback_agreements FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = supplier_id
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND role IN ('supplier', 'buyer')
    )
  );
