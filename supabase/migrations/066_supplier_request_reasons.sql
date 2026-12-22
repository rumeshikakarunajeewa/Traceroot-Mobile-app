-- Require a nonblank reason for both farmers and suppliers.
ALTER TABLE public.cancellation_requests
  DROP CONSTRAINT cancellation_requests_reason_check,
  ADD CONSTRAINT cancellation_requests_reason_check CHECK (
    btrim(reason, E' \t\n\r\f\013') <> ''
  );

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
    IF v_application.status NOT IN ('pending', 'agreement_sent') THEN
      RAISE EXCEPTION 'This project application has already been cancelled.'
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

-- Supplier reversals share the admin queue and its unique pending application index.
CREATE OR REPLACE FUNCTION public.request_supplier_rejection(p_target_id uuid, p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_request public.cancellation_requests%ROWTYPE;
  v_reason text := btrim(coalesce(p_reason, ''), E' \t\n\r\f\013');
BEGIN
  IF length(v_reason) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Provide a reason of 1 to 500 characters.';
  END IF;
  PERFORM 1 FROM public.buyback_project_applications a
  JOIN public.buyback_programs p ON p.id = a.program_id
  JOIN public.profiles s ON s.id = p.supplier_id
  WHERE a.id = p_target_id AND a.status = 'accepted'
    AND a.supplier_id = auth.uid() AND p.supplier_id = auth.uid() AND s.role = 'supplier'
  FOR UPDATE OF a;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only the supplier of an accepted application can request rejection.' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.cancellation_requests (target_type, application_id, requested_by, requester_role, reason)
  VALUES ('application', p_target_id, auth.uid(), 'supplier', v_reason)
  RETURNING * INTO v_request;
  RETURN to_jsonb(v_request);
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'An admin review is already pending for this application.';
END;
$$;
