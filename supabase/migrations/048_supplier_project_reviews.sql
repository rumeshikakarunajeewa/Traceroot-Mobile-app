-- Pending requests reserve a slot. Only accepted farmers count as enrolled.
ALTER TABLE public.buyback_project_applications
  DROP CONSTRAINT buyback_project_applications_status_check,
  ADD COLUMN reviewed_at timestamptz;

UPDATE public.buyback_project_applications a
SET status = CASE
  WHEN b.status IN ('active', 'fulfilled') THEN 'accepted'
  WHEN b.status IN ('cancelled', 'rejected') THEN 'rejected'
  ELSE 'pending' END
FROM public.buyback_agreements b
WHERE a.status = 'agreement_sent' AND b.id = a.agreement_id;
UPDATE public.buyback_project_applications SET status = 'pending' WHERE status = 'agreement_sent';

ALTER TABLE public.buyback_project_applications
  ADD CONSTRAINT buyback_project_applications_status_check
  CHECK (status IN ('pending', 'accepted', 'rejected'));
REVOKE UPDATE ON public.buyback_project_applications FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_project_applicants()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.buyback_programs p
  SET (reserved_farmers, enrolled_farmers) = (
    SELECT count(*) FILTER (WHERE a.status <> 'rejected'),
           count(*) FILTER (WHERE a.status = 'accepted')
    FROM public.buyback_project_applications a WHERE a.program_id = p.id
  )
  WHERE p.id = CASE WHEN TG_OP = 'INSERT' THEN NEW.program_id ELSE OLD.program_id END;
  RETURN NULL;
END;
$$;
DROP TRIGGER sync_project_applicants ON public.buyback_project_applications;
CREATE TRIGGER sync_project_applicants
AFTER INSERT OR DELETE OR UPDATE OF status ON public.buyback_project_applications
FOR EACH ROW EXECUTE FUNCTION public.sync_project_applicants();

UPDATE public.buyback_programs p
SET (reserved_farmers, enrolled_farmers) = (
  SELECT count(*) FILTER (WHERE a.status <> 'rejected'),
         count(*) FILTER (WHERE a.status = 'accepted')
  FROM public.buyback_project_applications a WHERE a.program_id = p.id
);

CREATE OR REPLACE FUNCTION public.buyback_program_has_started(p_program_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.buyback_programs p
    JOIN public.buyback_project_applications a ON a.program_id = p.id
    WHERE p.id = p_program_id AND p.status = 'active' AND a.status <> 'rejected'
  );
$$;

CREATE FUNCTION public.review_buyback_project_application(p_application_id uuid, p_decision text)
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
