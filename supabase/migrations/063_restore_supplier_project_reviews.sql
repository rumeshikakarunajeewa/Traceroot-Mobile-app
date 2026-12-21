-- Support databases still using agreement and cancellation workflows.
ALTER TABLE public.buyback_project_applications
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  DROP CONSTRAINT IF EXISTS buyback_project_applications_status_check,
  ADD CONSTRAINT buyback_project_applications_status_check
    CHECK (status IN ('pending','accepted','rejected','agreement_sent','cancelled'));

REVOKE UPDATE ON public.buyback_project_applications FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS sync_project_applicant_status ON public.buyback_project_applications;
CREATE OR REPLACE FUNCTION public.sync_project_applicants()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.buyback_programs p
  SET (reserved_farmers, enrolled_farmers) = (
    SELECT count(*) FILTER (WHERE a.status NOT IN ('rejected', 'cancelled')),
           count(*) FILTER (WHERE a.status IN ('accepted', 'agreement_sent'))
    FROM public.buyback_project_applications a WHERE a.program_id = p.id
  )
  WHERE p.id = CASE WHEN TG_OP = 'INSERT' THEN NEW.program_id ELSE OLD.program_id END;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS sync_project_applicants ON public.buyback_project_applications;
CREATE TRIGGER sync_project_applicants
AFTER INSERT OR DELETE OR UPDATE OF status ON public.buyback_project_applications
FOR EACH ROW EXECUTE FUNCTION public.sync_project_applicants();

UPDATE public.buyback_programs p
SET (reserved_farmers, enrolled_farmers) = (
  SELECT count(*) FILTER (WHERE a.status NOT IN ('rejected', 'cancelled')),
         count(*) FILTER (WHERE a.status IN ('accepted', 'agreement_sent'))
  FROM public.buyback_project_applications a WHERE a.program_id = p.id
)
WHERE EXISTS (
  SELECT 1 FROM public.buyback_project_applications a WHERE a.program_id = p.id
);

CREATE OR REPLACE FUNCTION public.review_buyback_project_application(p_application_id uuid, p_decision text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_project uuid;
BEGIN
  IF p_decision IS NULL OR p_decision NOT IN ('accepted', 'rejected') THEN
    RAISE EXCEPTION 'Choose Accept or Reject.' USING ERRCODE = '22023';
  END IF;

  -- Serialize reviews with project closure and slot reservations.
  SELECT p.id INTO v_project
  FROM public.buyback_programs p
  JOIN public.buyback_project_applications a ON a.program_id = p.id
  JOIN public.profiles s ON s.id = p.supplier_id
  WHERE a.id = p_application_id AND p.status = 'active'
    AND p.supplier_id = auth.uid() AND a.supplier_id = auth.uid() AND s.role = 'supplier'
  FOR UPDATE OF p;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only the supplier of an active project can review this request.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.buyback_project_applications
  SET status = p_decision, reviewed_at = now()
  WHERE id = p_application_id AND program_id = v_project AND status = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This request has already been reviewed.' USING ERRCODE = '22023';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.review_buyback_project_application(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_buyback_project_application(uuid,text) TO authenticated;
NOTIFY pgrst, 'reload schema';

