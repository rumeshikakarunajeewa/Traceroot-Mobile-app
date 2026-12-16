-- Add an explicit validity window to buyer/farmer supply agreements.
-- Each agreement still represents one quantity and one delivery date.

ALTER TABLE public.contracts
  ADD COLUMN IF NOT EXISTS agreement_start_date DATE,
  ADD COLUMN IF NOT EXISTS agreement_end_date DATE;

-- Keep existing listing-based agreements readable after the new terms are added.
UPDATE public.contracts
   SET agreement_start_date = COALESCE(agreement_start_date, LEAST(created_at::date, delivery_date)),
       agreement_end_date = COALESCE(agreement_end_date, delivery_date)
 WHERE listing_id IS NOT NULL
   AND delivery_date IS NOT NULL
   AND (agreement_start_date IS NULL OR agreement_end_date IS NULL);

ALTER TABLE public.contracts
  DROP CONSTRAINT IF EXISTS contracts_agreement_validity_check;
ALTER TABLE public.contracts
  ADD CONSTRAINT contracts_agreement_validity_check
  CHECK (
    listing_id IS NULL OR (
      agreement_start_date IS NOT NULL
      AND agreement_end_date IS NOT NULL
      AND agreement_start_date <= agreement_end_date
      AND delivery_date >= agreement_start_date
      AND delivery_date <= agreement_end_date
    )
  );

CREATE OR REPLACE FUNCTION public.validate_agreement_validity_dates()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.listing_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.agreement_start_date IS NULL OR NEW.agreement_end_date IS NULL THEN
    RAISE EXCEPTION 'Choose the agreement start and end dates.' USING ERRCODE = '22023';
  END IF;

  IF NEW.agreement_start_date < CURRENT_DATE THEN
    RAISE EXCEPTION 'The agreement start date cannot be in the past.' USING ERRCODE = '22023';
  END IF;

  IF NEW.agreement_end_date < NEW.agreement_start_date THEN
    RAISE EXCEPTION 'The agreement end date must be on or after its start date.' USING ERRCODE = '22023';
  END IF;

  IF NEW.delivery_date IS NULL
     OR NEW.delivery_date < NEW.agreement_start_date
     OR NEW.delivery_date > NEW.agreement_end_date THEN
    RAISE EXCEPTION 'The delivery date must fall within the agreement period.' USING ERRCODE = '22023';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_agreement_validity_dates ON public.contracts;
CREATE TRIGGER trg_validate_agreement_validity_dates
  BEFORE INSERT ON public.contracts
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_agreement_validity_dates();

CREATE OR REPLACE FUNCTION public.prevent_agreement_validity_date_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.listing_id IS NOT NULL AND (
    NEW.agreement_start_date IS DISTINCT FROM OLD.agreement_start_date
    OR NEW.agreement_end_date IS DISTINCT FROM OLD.agreement_end_date
  ) THEN
    RAISE EXCEPTION 'Agreement terms cannot be changed once sent.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_agreement_validity_date_changes ON public.contracts;
CREATE TRIGGER trg_prevent_agreement_validity_date_changes
  BEFORE UPDATE ON public.contracts
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_agreement_validity_date_changes();
