CREATE TABLE IF NOT EXISTS public.buyback_project_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id UUID NOT NULL REFERENCES public.buyback_programs(id) ON DELETE CASCADE,
  supplier_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  farmer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  requested_quantity NUMERIC(10, 2) NOT NULL
    CHECK (requested_quantity > 0 AND requested_quantity <= 100000),
  notes TEXT CHECK (char_length(notes) <= 400),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'agreement_sent')),
  agreement_id UUID REFERENCES public.buyback_agreements(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT buyback_project_applications_program_farmer_unique
    UNIQUE (program_id, farmer_id)
);

CREATE INDEX IF NOT EXISTS idx_buyback_project_applications_supplier_status
  ON public.buyback_project_applications (supplier_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_buyback_project_applications_farmer
  ON public.buyback_project_applications (farmer_id, created_at DESC);

ALTER TABLE public.buyback_project_applications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Buyback project parties view applications"
  ON public.buyback_project_applications;
CREATE POLICY "Buyback project parties view applications"
  ON public.buyback_project_applications
  FOR SELECT
  TO authenticated
  USING (auth.uid() = farmer_id OR auth.uid() = supplier_id);

DROP POLICY IF EXISTS "Farmers apply to active buyback projects"
  ON public.buyback_project_applications;
CREATE POLICY "Farmers apply to active buyback projects"
  ON public.buyback_project_applications
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = farmer_id
    AND status = 'pending'
    AND agreement_id IS NULL
  );

CREATE OR REPLACE FUNCTION public.validate_buyback_project_application()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_supplier_id UUID;
  v_status TEXT;
  v_max_farmers INTEGER;
  v_reserved_farmers INTEGER;
BEGIN
  IF auth.uid() IS NULL OR NEW.farmer_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Farmers can only apply to projects for their own account.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = NEW.farmer_id AND role = 'farmer'
  ) THEN
    RAISE EXCEPTION 'Only farmer accounts can apply to buy-back projects.'
      USING ERRCODE = '42501';
  END IF;

  SELECT supplier_id, status, max_farmers, reserved_farmers
  INTO v_supplier_id, v_status, v_max_farmers, v_reserved_farmers
  FROM public.buyback_programs
  WHERE id = NEW.program_id
  FOR UPDATE;

  IF NOT FOUND OR v_status <> 'active' THEN
    RAISE EXCEPTION 'This buy-back project is no longer active.'
      USING ERRCODE = '22023';
  END IF;

  IF v_reserved_farmers >= v_max_farmers THEN
    RAISE EXCEPTION 'This buy-back project has no farmer slots remaining.'
      USING ERRCODE = '22023';
  END IF;

  NEW.supplier_id := v_supplier_id;
  NEW.status := 'pending';
  NEW.agreement_id := NULL;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_buyback_project_application_agreement(
  p_application_id UUID,
  p_agreement_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_application public.buyback_project_applications%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_application
  FROM public.buyback_project_applications
  WHERE id = p_application_id
  FOR UPDATE;

  IF NOT FOUND OR v_application.supplier_id <> auth.uid() THEN
    RAISE EXCEPTION 'Project application was not found or is not owned by this supplier.'
      USING ERRCODE = '42501';
  END IF;

  IF v_application.status = 'agreement_sent'
     AND v_application.agreement_id = p_agreement_id THEN
    RETURN;
  END IF;

  IF v_application.status <> 'pending' THEN
    RAISE EXCEPTION 'This project application has already been processed.'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.buyback_agreements a
    WHERE a.id = p_agreement_id
      AND a.program_id = v_application.program_id
      AND a.supplier_id = v_application.supplier_id
      AND a.farmer_id = v_application.farmer_id
      AND a.created_at >= v_application.created_at
  ) THEN
    RAISE EXCEPTION 'The agreement must be a formal offer for this farmer and project created after the application.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.buyback_project_applications
  SET status = 'agreement_sent',
      agreement_id = p_agreement_id,
      updated_at = NOW()
  WHERE id = p_application_id;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_buyback_project_application
  ON public.buyback_project_applications;
CREATE TRIGGER trg_validate_buyback_project_application
  BEFORE INSERT ON public.buyback_project_applications
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_buyback_project_application();

DROP TRIGGER IF EXISTS trg_buyback_project_applications_updated_at
  ON public.buyback_project_applications;
CREATE TRIGGER trg_buyback_project_applications_updated_at
  BEFORE UPDATE ON public.buyback_project_applications
  FOR EACH ROW
  EXECUTE FUNCTION public.set_current_timestamp_updated_at();

REVOKE ALL ON FUNCTION public.validate_buyback_project_application() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mark_buyback_project_application_agreement(UUID, UUID)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_buyback_project_application_agreement(UUID, UUID)
  TO authenticated;
GRANT SELECT, INSERT ON public.buyback_project_applications TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'buyback_project_applications'
  ) THEN
    ALTER PUBLICATION supabase_realtime
      ADD TABLE public.buyback_project_applications;
  END IF;
END;
$$;
