-- Accepted applications remain active until an admin approves cancellation.
CREATE OR REPLACE FUNCTION public.request_buyback_cancellation(
  p_target_type TEXT,
  p_target_id UUID,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_reason TEXT := btrim(coalesce(p_reason, ''), E' \t\n\r\f\013');
  v_program public.buyback_programs%ROWTYPE;
  v_application public.buyback_project_applications%ROWTYPE;
  v_row public.cancellation_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in to request a cancellation.' USING ERRCODE = '42501';
  END IF;
  IF v_reason = '' THEN
    RAISE EXCEPTION 'Please give a reason.' USING ERRCODE = '22023';
  END IF;

  IF p_target_type = 'program' THEN
    SELECT * INTO v_program
    FROM public.buyback_programs
    WHERE id = p_target_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Program not found.' USING ERRCODE = 'P0002';
    END IF;
    IF v_uid <> v_program.supplier_id THEN
      RAISE EXCEPTION 'Only the supplier who published this program can request its cancellation.'
        USING ERRCODE = '42501';
    END IF;
    IF NOT public.buyback_program_has_started(v_program.id) THEN
      RAISE EXCEPTION 'This project has no active applications. It can be moved to draft or deleted directly.'
        USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.cancellation_requests (
      target_type, program_id, requested_by, requester_role, reason
    )
    VALUES ('program', v_program.id, v_uid, 'supplier', v_reason)
    RETURNING * INTO v_row;

  ELSIF p_target_type = 'application' THEN
    SELECT * INTO v_application
    FROM public.buyback_project_applications
    WHERE id = p_target_id
    FOR UPDATE;

    IF NOT FOUND OR v_uid <> v_application.farmer_id THEN
      RAISE EXCEPTION 'Project application was not found or is not yours.'
        USING ERRCODE = '42501';
    END IF;
    IF v_application.status NOT IN ('pending', 'accepted', 'agreement_sent') THEN
      RAISE EXCEPTION 'Only pending, accepted or agreement-sent applications can be cancelled.'
        USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.cancellation_requests (
      target_type, application_id, requested_by, requester_role, reason
    )
    VALUES ('application', v_application.id, v_uid, 'farmer', v_reason)
    RETURNING * INTO v_row;

  ELSE
    RAISE EXCEPTION 'Unknown cancellation target %.', p_target_type
      USING ERRCODE = '22023';
  END IF;

  RETURN to_jsonb(v_row);
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'A cancellation request is already waiting for admin review.'
      USING ERRCODE = '23505';
END;
$$;
