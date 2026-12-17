-- ─────────────────────────────────────────────────────────────────
-- TraceRoot Database Migration: 060_admin_review_application_cancellations.sql
-- Description: 047_project_only_buybacks redefined admin_review_cancellation
--   for 'program' requests only, but 048 lets farmers file 'application'
--   cancellation requests. Those could never be reviewed. This restores
--   one review function for both target types and notifies the requester
--   of the decision.
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.admin_review_cancellation(
  p_request_id UUID,
  p_decision TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID := auth.uid();
  v_notes TEXT := NULLIF(btrim(COALESCE(p_notes, '')), '');
  v_req public.cancellation_requests%ROWTYPE;
  v_target_id UUID;
  v_label TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_review_cancellation: admin role required' USING ERRCODE = '42501';
  END IF;
  IF p_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Decision must be approve or reject.' USING ERRCODE = '22023';
  END IF;
  IF p_decision = 'reject' AND v_notes IS NULL THEN
    RAISE EXCEPTION 'Give a reason when rejecting a cancellation request.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_req
  FROM public.cancellation_requests
  WHERE id = p_request_id AND target_type IN ('program', 'application')
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cancellation request not found.' USING ERRCODE = 'P0002';
  END IF;
  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'This request has already been %.', v_req.status USING ERRCODE = '22023';
  END IF;

  IF v_req.target_type = 'program' THEN
    v_target_id := v_req.program_id;
    SELECT format('project %s (%s)', program_code, crop_name) INTO v_label
    FROM public.buyback_programs WHERE id = v_req.program_id;
  ELSE
    v_target_id := v_req.application_id;
    SELECT format('your application to project %s (%s)', b.program_code, b.crop_name) INTO v_label
    FROM public.buyback_project_applications a
    JOIN public.buyback_programs b ON b.id = a.program_id
    WHERE a.id = v_req.application_id;
  END IF;

  IF p_decision = 'approve' THEN
    IF v_req.target_type = 'program' THEN
      UPDATE public.buyback_programs
      SET status = 'closed', updated_at = NOW()
      WHERE id = v_req.program_id;
    ELSE
      UPDATE public.buyback_project_applications
      SET status = 'cancelled', updated_at = NOW()
      WHERE id = v_req.application_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Project application was not found.' USING ERRCODE = 'P0002';
      END IF;
    END IF;
  END IF;

  UPDATE public.cancellation_requests
  SET status = CASE WHEN p_decision = 'approve' THEN 'approved' ELSE 'rejected' END,
      reviewed_by = v_admin,
      reviewed_at = NOW(),
      admin_notes = v_notes
  WHERE id = v_req.id
  RETURNING * INTO v_req;

  INSERT INTO public.admin_audit_logs (admin_id, action, target_entity, target_id, details)
  VALUES (
    v_admin,
    CASE WHEN p_decision = 'approve' THEN 'CANCELLATION_APPROVED' ELSE 'CANCELLATION_REJECTED' END,
    CASE WHEN v_req.target_type = 'program' THEN 'buyback_programs' ELSE 'buyback_project_applications' END,
    v_target_id::TEXT,
    jsonb_build_object(
      'request_code', v_req.request_code,
      'requester_role', v_req.requester_role,
      'reason', v_req.reason,
      'admin_notes', v_notes
    )
  );

  INSERT INTO public.notifications (user_id, title, body, type, ref_key)
  VALUES (
    v_req.requested_by,
    CASE WHEN p_decision = 'approve' THEN 'Cancellation approved' ELSE 'Cancellation rejected' END,
    CASE WHEN p_decision = 'approve'
      THEN format('An admin approved cancelling %s.', COALESCE(v_label, 'your buy-back project'))
      ELSE format('An admin rejected cancelling %s. Note: %s', COALESCE(v_label, 'your buy-back project'), v_notes)
    END,
    'contract',
    'cancellation:' || v_req.id
  );

  RETURN to_jsonb(v_req);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_cancellation(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_cancellation(UUID, TEXT, TEXT) TO authenticated;
