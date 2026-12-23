-- Keep farmer history and linked cancellation records intact.
ALTER TABLE public.buyback_project_applications
  ADD COLUMN IF NOT EXISTS supplier_deleted_at timestamptz;

CREATE OR REPLACE FUNCTION public.delete_rejected_buyback_request(p_application_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.buyback_project_applications a
  SET supplier_deleted_at = now()
  FROM public.buyback_programs p
  JOIN public.profiles s ON s.id = p.supplier_id
  WHERE a.id = p_application_id AND a.program_id = p.id
    AND a.supplier_id = auth.uid() AND p.supplier_id = auth.uid()
    AND s.role = 'supplier' AND a.status = 'rejected'
    AND a.supplier_deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This rejected request is no longer available.' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.delete_rejected_buyback_request(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_rejected_buyback_request(uuid) TO authenticated;
NOTIFY pgrst, 'reload schema';
