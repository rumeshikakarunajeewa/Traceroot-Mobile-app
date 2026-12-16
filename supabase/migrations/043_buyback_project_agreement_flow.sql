-- Keep project capacity and enrollment counts in sync with linked agreements.
ALTER TABLE public.buyback_programs
  ADD COLUMN IF NOT EXISTS reserved_farmers INTEGER NOT NULL DEFAULT 0
    CHECK (reserved_farmers >= 0);

UPDATE public.buyback_programs p
SET reserved_farmers = (
      SELECT COUNT(*)::INTEGER
      FROM public.buyback_agreements a
      WHERE a.program_id = p.id
        AND a.status IN ('pending', 'active', 'fulfilled')
    ),
    enrolled_farmers = (
      SELECT COUNT(*)::INTEGER
      FROM public.buyback_agreements a
      WHERE a.program_id = p.id
        AND a.status IN ('active', 'fulfilled')
    );

CREATE INDEX IF NOT EXISTS idx_buyback_agreements_program_status
  ON public.buyback_agreements (program_id, status)
  WHERE program_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.enforce_buyback_project_agreement()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_program public.buyback_programs%ROWTYPE;
  v_reserved INTEGER;
  v_actor UUID := auth.uid();
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.program_id IS NOT NULL
       AND NEW.program_id IS NOT NULL
       AND NEW.program_id IS DISTINCT FROM OLD.program_id THEN
      RAISE EXCEPTION 'An agreement cannot be moved to another buy-back project.'
        USING ERRCODE = '22023';
    END IF;

    IF OLD.program_id IS NOT NULL
       AND NEW.program_id IS NULL
       AND EXISTS (
         SELECT 1 FROM public.buyback_programs WHERE id = OLD.program_id
       ) THEN
      RAISE EXCEPTION 'A project-linked agreement cannot be unlinked.'
        USING ERRCODE = '22023';
    END IF;

    IF OLD.status IN ('rejected', 'cancelled')
       AND NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'A rejected or cancelled agreement cannot be reopened.'
        USING ERRCODE = '22023';
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status AND v_actor IS NOT NULL
       AND NOT public.is_admin() THEN
      IF v_actor = OLD.farmer_id THEN
        IF OLD.status <> 'pending' OR NEW.status NOT IN ('active', 'rejected') THEN
          RAISE EXCEPTION 'Farmers can only accept or reject a pending agreement.'
            USING ERRCODE = '42501';
        END IF;
      ELSIF v_actor = OLD.supplier_id THEN
        IF NOT (
          (OLD.status = 'pending' AND NEW.status = 'cancelled')
          OR (OLD.status = 'active' AND NEW.status = 'fulfilled')
        ) THEN
          RAISE EXCEPTION 'Suppliers can withdraw pending offers or fulfill active agreements only.'
            USING ERRCODE = '42501';
        END IF;
      ELSE
        RAISE EXCEPTION 'Only the agreement parties can change its status.'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    IF NEW.program_id IS NOT NULL AND (
      NEW.supplier_id IS DISTINCT FROM OLD.supplier_id
      OR NEW.farmer_id IS DISTINCT FROM OLD.farmer_id
      OR NEW.crop_name IS DISTINCT FROM OLD.crop_name
      OR NEW.target_quantity IS DISTINCT FROM OLD.target_quantity
      OR NEW.unit IS DISTINCT FROM OLD.unit
      OR NEW.agreed_price IS DISTINCT FROM OLD.agreed_price
      OR NEW.deadline IS DISTINCT FROM OLD.deadline
    ) THEN
      RAISE EXCEPTION 'The terms of a project-linked agreement cannot be changed after it is sent.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF NEW.program_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_program
  FROM public.buyback_programs
  WHERE id = NEW.program_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The linked buy-back project no longer exists.'
      USING ERRCODE = 'P0002';
  END IF;

  IF NEW.supplier_id IS DISTINCT FROM v_program.supplier_id
     OR lower(btrim(NEW.crop_name)) IS DISTINCT FROM lower(btrim(v_program.crop_name))
     OR NEW.unit IS DISTINCT FROM v_program.unit
     OR NEW.agreed_price IS DISTINCT FROM v_program.buyback_price THEN
    RAISE EXCEPTION 'Agreement crop, unit, price, and supplier must match the published project.'
      USING ERRCODE = '22023';
  END IF;

  IF NEW.status IN ('pending', 'active') AND v_program.status <> 'active' THEN
    RAISE EXCEPTION 'Only active buy-back projects can receive or activate agreements.'
      USING ERRCODE = '22023';
  END IF;

  IF NEW.status IN ('pending', 'active', 'fulfilled') THEN
    IF EXISTS (
      SELECT 1
      FROM public.buyback_agreements a
      WHERE a.program_id = NEW.program_id
        AND a.farmer_id = NEW.farmer_id
        AND a.id IS DISTINCT FROM NEW.id
        AND a.status IN ('pending', 'active', 'fulfilled')
    ) THEN
      RAISE EXCEPTION 'This farmer already has an open or completed agreement for the project.'
        USING ERRCODE = '23505';
    END IF;

    SELECT COUNT(*)::INTEGER INTO v_reserved
    FROM public.buyback_agreements a
    WHERE a.program_id = NEW.program_id
      AND a.status IN ('pending', 'active', 'fulfilled')
      AND a.id IS DISTINCT FROM NEW.id;

    IF v_reserved >= v_program.max_farmers THEN
      RAISE EXCEPTION 'This buy-back project has no farmer slots remaining.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.refresh_buyback_project_counts()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_program_id UUID;
BEGIN
  v_program_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.program_id ELSE NEW.program_id END;

  IF v_program_id IS NOT NULL THEN
    UPDATE public.buyback_programs p
    SET reserved_farmers = (
          SELECT COUNT(*)::INTEGER
          FROM public.buyback_agreements a
          WHERE a.program_id = v_program_id
            AND a.status IN ('pending', 'active', 'fulfilled')
        ),
        enrolled_farmers = (
          SELECT COUNT(*)::INTEGER
          FROM public.buyback_agreements a
          WHERE a.program_id = v_program_id
            AND a.status IN ('active', 'fulfilled')
        ),
        updated_at = NOW()
    WHERE p.id = v_program_id;
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_buyback_project_capacity()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.max_farmers < OLD.reserved_farmers THEN
    RAISE EXCEPTION 'Farmer slots cannot be reduced below the number already reserved.'
      USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_buyback_project_agreement ON public.buyback_agreements;
CREATE TRIGGER trg_buyback_project_agreement
  BEFORE INSERT OR UPDATE OF program_id, status, supplier_id, farmer_id, crop_name,
    target_quantity, unit, agreed_price, deadline
  ON public.buyback_agreements
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_buyback_project_agreement();

DROP TRIGGER IF EXISTS trg_refresh_buyback_project_counts ON public.buyback_agreements;
CREATE TRIGGER trg_refresh_buyback_project_counts
  AFTER INSERT OR UPDATE OF program_id, status OR DELETE
  ON public.buyback_agreements
  FOR EACH ROW
  EXECUTE FUNCTION public.refresh_buyback_project_counts();

DROP TRIGGER IF EXISTS trg_enforce_buyback_project_capacity ON public.buyback_programs;
CREATE TRIGGER trg_enforce_buyback_project_capacity
  BEFORE UPDATE OF max_farmers
  ON public.buyback_programs
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_buyback_project_capacity();

REVOKE ALL ON FUNCTION public.enforce_buyback_project_agreement() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.refresh_buyback_project_counts() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enforce_buyback_project_capacity() FROM PUBLIC;
