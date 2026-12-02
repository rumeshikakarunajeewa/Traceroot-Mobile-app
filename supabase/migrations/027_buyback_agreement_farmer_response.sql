-- ─────────────────────────────────────────────────────────────────
-- TraceRoot Database Migration: 027_buyback_agreement_farmer_response.sql
-- Description: Support explicit farmer rejection ('rejected') on pending
--              buyback agreements and prevent farmers from rejecting an
--              already accepted ('active' / 'fulfilled') agreement.
-- ─────────────────────────────────────────────────────────────────

-- 1. Expand status check constraint to support 'rejected'
DO $$
DECLARE
  con_name TEXT;
BEGIN
  SELECT c.conname INTO con_name
  FROM pg_constraint c
  JOIN pg_class t ON c.conrelid = t.oid
  WHERE t.relname = 'buyback_agreements'
    AND c.contype = 'c'
    AND pg_get_constraintdef(c.oid) ILIKE '%status%';

  IF con_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE buyback_agreements DROP CONSTRAINT IF EXISTS %I', con_name);
  END IF;
END $$;

ALTER TABLE buyback_agreements
  ADD CONSTRAINT buyback_agreements_status_check
  CHECK (status IN ('pending', 'active', 'fulfilled', 'rejected', 'cancelled'));

-- 2. Enforce buyback status rules:
--    a) Only the partner farmer can accept/activate a pending agreement ('pending' -> 'active').
--    b) Once accepted ('active' or 'fulfilled'), a farmer cannot reject or revert it.
CREATE OR REPLACE FUNCTION public.enforce_buyback_farmer_acceptance_lock()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  acting_uid UUID;
BEGIN
  acting_uid := auth.uid();

  -- Block supplier from activating a pending agreement on behalf of the farmer
  IF acting_uid IS NOT NULL
     AND acting_uid = OLD.supplier_id
     AND acting_uid <> OLD.farmer_id THEN
    IF OLD.status = 'pending' AND NEW.status = 'active' THEN
      RAISE EXCEPTION 'Only the partner farmer can accept and activate a buyback agreement.';
    END IF;
  END IF;

  -- Block farmer from rejecting/reverting once accepted or modifying a finalized rejection
  IF acting_uid IS NOT NULL
     AND acting_uid = OLD.farmer_id
     AND acting_uid <> OLD.supplier_id THEN
    IF OLD.status IN ('active', 'fulfilled')
       AND NEW.status IN ('rejected', 'cancelled', 'pending') THEN
      RAISE EXCEPTION 'Cannot reject or revert a buyback agreement after it has been accepted.';
    END IF;

    IF OLD.status IN ('rejected', 'cancelled')
       AND NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Cannot modify a finalized buyback agreement.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_buyback_farmer_acceptance_lock ON buyback_agreements;
CREATE TRIGGER trg_buyback_farmer_acceptance_lock
  BEFORE UPDATE ON buyback_agreements
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_buyback_farmer_acceptance_lock();
