-- ─────────────────────────────────────────────────────────────────
-- TraceRoot Database Migration: 049_farmer_buyer_agreements.sql
-- Description: Farmer ↔ buyer supply agreements built on the existing
--              `contracts` table. A buyer requests an agreement against a
--              live marketplace listing; the farmer accepts or rejects it.
--
--   pending ──farmer──▶ accepted ──farmer──▶ delivered ──buyer──▶ completed
--      │ farmer ▶ rejected      │ either ▶ cancelled
--      │ buyer  ▶ cancelled
--
-- Accepting reserves stock from the listing; cancelling an accepted
-- agreement gives the stock back.
-- ─────────────────────────────────────────────────────────────────

-- 1. Columns ───────────────────────────────────────────────────────
ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS listing_id UUID REFERENCES public.harvest_listings(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS delivery_location TEXT,
  ADD COLUMN IF NOT EXISTS payment_terms TEXT,
  ADD COLUMN IF NOT EXISTS buyer_note TEXT,
  ADD COLUMN IF NOT EXISTS farmer_note TEXT,
  ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.contracts ALTER COLUMN farming_type SET DEFAULT 'any';

ALTER TABLE public.contracts DROP CONSTRAINT IF EXISTS contracts_payment_terms_check;
ALTER TABLE public.contracts
  ADD CONSTRAINT contracts_payment_terms_check
  CHECK (payment_terms IS NULL OR payment_terms IN ('cash_on_delivery', 'bank_transfer', 'advance_50'));

-- 2. Status values (keep legacy values for old rows) ──────────────
DO $$
DECLARE
  con_name TEXT;
BEGIN
  FOR con_name IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'contracts'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.contracts DROP CONSTRAINT IF EXISTS %I', con_name);
  END LOOP;
END $$;

ALTER TABLE public.contracts
  ADD CONSTRAINT contracts_status_check
  CHECK (status IN (
    'open', 'matched', 'in_progress', 'completed', 'disputed', 'cancelled',
    'pending', 'accepted', 'rejected', 'delivered'
  ));

CREATE INDEX IF NOT EXISTS idx_contracts_listing ON public.contracts(listing_id);
CREATE INDEX IF NOT EXISTS idx_contracts_farmer_status ON public.contracts(farmer_id, status);

-- 3. Request validation (BEFORE INSERT) ───────────────────────────
CREATE OR REPLACE FUNCTION public.validate_agreement_request()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_listing RECORD;
BEGIN
  -- Legacy contract rows (no listing) keep their old behaviour.
  IF NEW.listing_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF v_actor IS NOT NULL AND v_actor <> NEW.buyer_id THEN
    RAISE EXCEPTION 'You can only request agreements for your own account.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = NEW.buyer_id AND role = 'buyer') THEN
    RAISE EXCEPTION 'Only buyer accounts can request agreements.'
      USING ERRCODE = '42501';
  END IF;

  SELECT l.id, l.farmer_id, l.harvest_id, l.title, l.unit, l.available_qty, l.is_active,
         h.crop_name, h.farming_type
    INTO v_listing
  FROM public.harvest_listings l
  LEFT JOIN public.harvests h ON h.id = l.harvest_id
  WHERE l.id = NEW.listing_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This listing is no longer available.' USING ERRCODE = 'P0002';
  END IF;

  IF NOT COALESCE(v_listing.is_active, FALSE) THEN
    RAISE EXCEPTION 'This listing is not live right now.' USING ERRCODE = '22023';
  END IF;

  IF NEW.quantity IS NULL OR NEW.quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity must be more than 0.' USING ERRCODE = '22023';
  END IF;

  IF NEW.quantity > COALESCE(v_listing.available_qty, 0) THEN
    RAISE EXCEPTION 'Only % % is available for this listing.',
      v_listing.available_qty, COALESCE(v_listing.unit, 'kg')
      USING ERRCODE = '22023';
  END IF;

  IF NEW.price_agreed IS NULL OR NEW.price_agreed <= 0 OR NEW.price_agreed > 1000000 THEN
    RAISE EXCEPTION 'Price must be between 0.01 and 1,000,000 LKR.' USING ERRCODE = '22023';
  END IF;

  IF NEW.delivery_date IS NULL OR NEW.delivery_date < CURRENT_DATE THEN
    RAISE EXCEPTION 'Choose a delivery date from today onwards.' USING ERRCODE = '22023';
  END IF;

  IF v_listing.farmer_id = NEW.buyer_id THEN
    RAISE EXCEPTION 'You cannot make an agreement with yourself.' USING ERRCODE = '22023';
  END IF;

  -- Derive the farmer side from the listing so it cannot be spoofed.
  NEW.farmer_id := v_listing.farmer_id;
  NEW.harvest_id := v_listing.harvest_id;
  NEW.crop_required := COALESCE(NULLIF(trim(v_listing.crop_name), ''), v_listing.title);
  NEW.unit := COALESCE(v_listing.unit, 'kg');
  NEW.farming_type := CASE
    WHEN v_listing.farming_type IN ('greenhouse', 'open_field') THEN v_listing.farming_type
    ELSE 'any'
  END;
  NEW.status := 'pending';
  NEW.buyer_note := NULLIF(left(trim(COALESCE(NEW.buyer_note, '')), 500), '');
  NEW.delivery_location := NULLIF(left(trim(COALESCE(NEW.delivery_location, '')), 200), '');
  NEW.farmer_note := NULL;
  NEW.accepted_at := NULL;
  NEW.delivered_at := NULL;
  NEW.completed_at := NULL;
  NEW.cancelled_at := NULL;
  NEW.cancelled_by := NULL;
  NEW.created_at := NOW();
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_agreement_request ON public.contracts;
CREATE TRIGGER trg_validate_agreement_request
  BEFORE INSERT ON public.contracts
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_agreement_request();

-- 4. Status transitions + stock (BEFORE UPDATE) ───────────────────
CREATE OR REPLACE FUNCTION public.enforce_agreement_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_is_farmer BOOLEAN;
  v_is_buyer BOOLEAN;
  v_available DECIMAL(10,2);
BEGIN
  IF OLD.listing_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Parties, listing and agreed terms never change after the request is made.
  IF NEW.buyer_id IS DISTINCT FROM OLD.buyer_id
     OR NEW.farmer_id IS DISTINCT FROM OLD.farmer_id
     OR NEW.listing_id IS DISTINCT FROM OLD.listing_id
     OR NEW.harvest_id IS DISTINCT FROM OLD.harvest_id
     OR NEW.quantity IS DISTINCT FROM OLD.quantity
     OR NEW.price_agreed IS DISTINCT FROM OLD.price_agreed
     OR NEW.unit IS DISTINCT FROM OLD.unit
     OR NEW.delivery_date IS DISTINCT FROM OLD.delivery_date
     OR NEW.delivery_location IS DISTINCT FROM OLD.delivery_location
     OR NEW.payment_terms IS DISTINCT FROM OLD.payment_terms
     OR NEW.crop_required IS DISTINCT FROM OLD.crop_required
     OR NEW.buyer_note IS DISTINCT FROM OLD.buyer_note THEN
    RAISE EXCEPTION 'Agreement terms cannot be changed once sent.' USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    -- Only the farmer's note may change without a status change.
    NEW.updated_at := NOW();
    RETURN NEW;
  END IF;

  IF OLD.status IN ('rejected', 'cancelled', 'completed') THEN
    RAISE EXCEPTION 'This agreement is closed and cannot be changed.' USING ERRCODE = '42501';
  END IF;

  v_is_farmer := v_actor IS NOT NULL AND v_actor = OLD.farmer_id;
  v_is_buyer := v_actor IS NOT NULL AND v_actor = OLD.buyer_id;

  -- Service role / SQL editor (no auth.uid()) and admins may do anything valid.
  IF v_actor IS NULL OR public.is_admin() THEN
    v_is_farmer := TRUE;
    v_is_buyer := TRUE;
  END IF;

  IF OLD.status = 'pending' AND NEW.status = 'accepted' THEN
    IF NOT v_is_farmer THEN
      RAISE EXCEPTION 'Only the farmer can accept this agreement.' USING ERRCODE = '42501';
    END IF;

    SELECT available_qty INTO v_available
    FROM public.harvest_listings
    WHERE id = OLD.listing_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'The listing for this agreement no longer exists.' USING ERRCODE = 'P0002';
    END IF;

    IF COALESCE(v_available, 0) < OLD.quantity THEN
      RAISE EXCEPTION 'Not enough stock: only % % left on this listing. Add stock first.',
        COALESCE(v_available, 0), OLD.unit
        USING ERRCODE = '22023';
    END IF;

    UPDATE public.harvest_listings
       SET available_qty = available_qty - OLD.quantity,
           is_active = CASE WHEN available_qty - OLD.quantity > 0 THEN is_active ELSE FALSE END
     WHERE id = OLD.listing_id;

    NEW.accepted_at := NOW();

  ELSIF OLD.status = 'pending' AND NEW.status = 'rejected' THEN
    IF NOT v_is_farmer THEN
      RAISE EXCEPTION 'Only the farmer can reject this agreement.' USING ERRCODE = '42501';
    END IF;

  ELSIF OLD.status = 'pending' AND NEW.status = 'cancelled' THEN
    IF NOT v_is_buyer THEN
      RAISE EXCEPTION 'Only the buyer can withdraw a pending request. Reject it instead.'
        USING ERRCODE = '42501';
    END IF;
    NEW.cancelled_at := NOW();
    NEW.cancelled_by := v_actor;

  ELSIF OLD.status = 'accepted' AND NEW.status = 'delivered' THEN
    IF NOT v_is_farmer THEN
      RAISE EXCEPTION 'Only the farmer can mark this agreement as delivered.' USING ERRCODE = '42501';
    END IF;
    NEW.delivered_at := NOW();

  ELSIF OLD.status = 'accepted' AND NEW.status = 'cancelled' THEN
    IF NOT (v_is_farmer OR v_is_buyer) THEN
      RAISE EXCEPTION 'Only the buyer or farmer can cancel this agreement.' USING ERRCODE = '42501';
    END IF;

    -- Give the reserved stock back to the listing.
    UPDATE public.harvest_listings
       SET available_qty = LEAST(available_qty + OLD.quantity, 1000000)
     WHERE id = OLD.listing_id;

    NEW.cancelled_at := NOW();
    NEW.cancelled_by := v_actor;

  ELSIF OLD.status = 'delivered' AND NEW.status = 'completed' THEN
    IF NOT v_is_buyer THEN
      RAISE EXCEPTION 'Only the buyer can confirm the delivery was received.' USING ERRCODE = '42501';
    END IF;
    NEW.completed_at := NOW();

  ELSE
    RAISE EXCEPTION 'An agreement cannot move from % to %.', OLD.status, NEW.status
      USING ERRCODE = '22023';
  END IF;

  NEW.farmer_note := NULLIF(left(trim(COALESCE(NEW.farmer_note, '')), 500), '');
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_agreement_transition ON public.contracts;
CREATE TRIGGER trg_enforce_agreement_transition
  BEFORE UPDATE ON public.contracts
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_agreement_transition();

-- 5. RLS ───────────────────────────────────────────────────────────
ALTER TABLE public.contracts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Buyer manages own contracts" ON public.contracts;
DROP POLICY IF EXISTS "Farmer accepts contract" ON public.contracts;

DROP POLICY IF EXISTS "Buyer reads own contracts" ON public.contracts;
CREATE POLICY "Buyer reads own contracts"
  ON public.contracts FOR SELECT
  USING (auth.uid() = buyer_id);

DROP POLICY IF EXISTS "Buyer creates own contracts" ON public.contracts;
CREATE POLICY "Buyer creates own contracts"
  ON public.contracts FOR INSERT
  WITH CHECK (auth.uid() = buyer_id);

DROP POLICY IF EXISTS "Buyer updates own contracts" ON public.contracts;
CREATE POLICY "Buyer updates own contracts"
  ON public.contracts FOR UPDATE
  USING (auth.uid() = buyer_id)
  WITH CHECK (auth.uid() = buyer_id);

DROP POLICY IF EXISTS "Farmer reads own contracts" ON public.contracts;
CREATE POLICY "Farmer reads own contracts"
  ON public.contracts FOR SELECT
  USING (auth.uid() = farmer_id);

DROP POLICY IF EXISTS "Farmer updates own contracts" ON public.contracts;
CREATE POLICY "Farmer updates own contracts"
  ON public.contracts FOR UPDATE
  USING (auth.uid() = farmer_id)
  WITH CHECK (auth.uid() = farmer_id);

DROP POLICY IF EXISTS "Admin reads all contracts" ON public.contracts;
CREATE POLICY "Admin reads all contracts"
  ON public.contracts FOR SELECT
  USING (public.is_admin());

-- 6. Notifications for both parties ───────────────────────────────
CREATE OR REPLACE FUNCTION public.notify_contract_parties()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_recipient UUID;
  v_title TEXT;
  v_body TEXT;
  v_qty TEXT;
BEGIN
  v_qty := trim(to_char(NEW.quantity, 'FM999999990.##')) || ' ' || COALESCE(NEW.unit, 'kg');

  -- Legacy contracts: buyer-only notifications, as before.
  IF NEW.listing_id IS NULL THEN
    v_recipient := NEW.buyer_id;
    IF TG_OP = 'INSERT' THEN
      v_title := 'Contract request created';
      v_body := format('Your contract request for %s has been created.', NEW.crop_required);
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
      v_title := 'Contract updated';
      v_body := format('Your %s contract status changed to %s.', NEW.crop_required, NEW.status);
    ELSE
      RETURN NEW;
    END IF;

  ELSIF TG_OP = 'INSERT' THEN
    v_recipient := NEW.farmer_id;
    v_title := 'New agreement request';
    v_body := format('A buyer wants %s of %s by %s. Review it in your Marketplace.',
      v_qty, NEW.crop_required, to_char(NEW.delivery_date, 'DD Mon YYYY'));

  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    CASE NEW.status
      WHEN 'accepted' THEN
        v_recipient := NEW.buyer_id;
        v_title := 'Agreement accepted';
        v_body := format('The farmer accepted your agreement for %s of %s.', v_qty, NEW.crop_required);
      WHEN 'rejected' THEN
        v_recipient := NEW.buyer_id;
        v_title := 'Agreement declined';
        v_body := format('The farmer declined your %s agreement.%s', NEW.crop_required,
          CASE WHEN NEW.farmer_note IS NOT NULL THEN ' Reason: ' || NEW.farmer_note ELSE '' END);
      WHEN 'delivered' THEN
        v_recipient := NEW.buyer_id;
        v_title := 'Agreement delivered';
        v_body := format('%s of %s has been delivered. Please confirm you received it.', v_qty, NEW.crop_required);
      WHEN 'completed' THEN
        v_recipient := NEW.farmer_id;
        v_title := 'Agreement completed';
        v_body := format('The buyer confirmed receiving %s of %s.', v_qty, NEW.crop_required);
      WHEN 'cancelled' THEN
        v_recipient := CASE WHEN NEW.cancelled_by = NEW.farmer_id THEN NEW.buyer_id ELSE NEW.farmer_id END;
        v_title := 'Agreement cancelled';
        v_body := format('The %s agreement for %s was cancelled.', NEW.crop_required, v_qty);
      ELSE
        RETURN NEW;
    END CASE;
  ELSE
    RETURN NEW;
  END IF;

  IF v_recipient IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, body, type, ref_id, ref_key)
    VALUES (v_recipient, v_title, v_body, 'contract', NEW.id, NEW.id::TEXT);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_buyer_contract_change ON public.contracts;
DROP TRIGGER IF EXISTS trg_notify_contract_parties ON public.contracts;
CREATE TRIGGER trg_notify_contract_parties
  AFTER INSERT OR UPDATE OF status ON public.contracts
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_contract_parties();

-- 7. Realtime ──────────────────────────────────────────────────────
ALTER TABLE public.contracts REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'contracts'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.contracts;
    END IF;
  END IF;
END $$;
