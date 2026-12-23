ALTER TABLE public.buyback_project_applications
  DROP CONSTRAINT IF EXISTS buyback_project_applications_status_check;

ALTER TABLE public.buyback_project_applications
  ADD CONSTRAINT buyback_project_applications_status_check
  CHECK (status IN ('pending', 'agreement_sent', 'cancelled'));

ALTER TABLE public.cancellation_requests
  ADD COLUMN IF NOT EXISTS application_id UUID
    REFERENCES public.buyback_project_applications(id) ON DELETE CASCADE;

ALTER TABLE public.cancellation_requests
  DROP CONSTRAINT IF EXISTS cancellation_requests_target_type_check,
  DROP CONSTRAINT IF EXISTS cancellation_target_matches;

ALTER TABLE public.cancellation_requests
  ADD CONSTRAINT cancellation_requests_target_type_check
    CHECK (target_type IN ('agreement', 'program', 'application')),
  ADD CONSTRAINT cancellation_target_matches CHECK (
    (target_type = 'agreement' AND agreement_id IS NOT NULL AND program_id IS NULL AND application_id IS NULL)
    OR (target_type = 'program' AND program_id IS NOT NULL AND agreement_id IS NULL AND application_id IS NULL)
    OR (target_type = 'application' AND application_id IS NOT NULL AND agreement_id IS NULL AND program_id IS NULL)
  );

CREATE UNIQUE INDEX IF NOT EXISTS uq_cancellation_pending_application
  ON public.cancellation_requests (application_id)
  WHERE status = 'pending' AND application_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.sync_project_applicants()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_program_id UUID;
BEGIN
  v_program_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.program_id ELSE NEW.program_id END;

  UPDATE public.buyback_programs p
  SET (reserved_farmers, enrolled_farmers) = (
    SELECT count(*), count(*)
    FROM public.buyback_project_applications a
    WHERE a.program_id = p.id AND a.status <> 'cancelled'
  )
  WHERE p.id = v_program_id;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS sync_project_applicants
  ON public.buyback_project_applications;
CREATE TRIGGER sync_project_applicants
AFTER INSERT OR DELETE
ON public.buyback_project_applications
FOR EACH ROW
EXECUTE FUNCTION public.sync_project_applicants();

DROP TRIGGER IF EXISTS sync_project_applicant_status
  ON public.buyback_project_applications;
CREATE TRIGGER sync_project_applicant_status
AFTER UPDATE OF status
ON public.buyback_project_applications
FOR EACH ROW
EXECUTE FUNCTION public.sync_project_applicants();

UPDATE public.buyback_programs p
SET (reserved_farmers, enrolled_farmers) = (
  SELECT count(*), count(*)
  FROM public.buyback_project_applications a
  WHERE a.program_id = p.id AND a.status <> 'cancelled'
);

CREATE OR REPLACE FUNCTION public.buyback_program_has_started(p_program_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.buyback_programs p
    WHERE p.id = p_program_id
      AND p.status = 'active'
      AND EXISTS (
        SELECT 1
        FROM public.buyback_project_applications a
        WHERE a.program_id = p.id AND a.status <> 'cancelled'
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.cancel_farmer_buyback_project_application(
  p_application_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_application public.buyback_project_applications%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in to cancel a project application.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_application
  FROM public.buyback_project_applications
  WHERE id = p_application_id
  FOR UPDATE;

  IF NOT FOUND OR v_application.farmer_id <> v_uid THEN
    RAISE EXCEPTION 'Project application was not found or is not yours.'
      USING ERRCODE = '42501';
  END IF;

  IF v_application.status = 'agreement_sent' THEN
    RAISE EXCEPTION 'This project has been accepted. Submit a cancellation request for admin approval.'
      USING ERRCODE = '42501';
  END IF;
  IF v_application.status <> 'pending' THEN
    RAISE EXCEPTION 'This project application has already been cancelled.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.buyback_project_applications
  SET status = 'cancelled', updated_at = NOW()
  WHERE id = v_application.id;

  RETURN jsonb_build_object('application_id', v_application.id, 'status', 'cancelled');
END;
$$;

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
  v_reason TEXT := btrim(COALESCE(p_reason, ''));
  v_program public.buyback_programs%ROWTYPE;
  v_application public.buyback_project_applications%ROWTYPE;
  v_row public.cancellation_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in to request a cancellation.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_reason) < 10 THEN
    RAISE EXCEPTION 'Please give a reason of at least 10 characters.' USING ERRCODE = '22023';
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

    INSERT INTO public.cancellation_requests (target_type, program_id, requested_by, requester_role, reason)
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
    IF v_application.status <> 'agreement_sent' THEN
      RAISE EXCEPTION 'Only an accepted project application requires an admin cancellation request.'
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

CREATE OR REPLACE FUNCTION public.withdraw_cancellation_request(p_request_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.cancellation_requests%ROWTYPE;
BEGIN
  UPDATE public.cancellation_requests
  SET status = 'withdrawn', reviewed_at = NOW()
  WHERE target_type IN ('program', 'application')
    AND id = p_request_id
    AND requested_by = auth.uid()
    AND status = 'pending'
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only your own pending request can be withdrawn.'
      USING ERRCODE = '42501';
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

DROP POLICY IF EXISTS "View project cancellations"
  ON public.cancellation_requests;
CREATE POLICY "View project cancellations"
  ON public.cancellation_requests
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR requested_by = auth.uid()
    OR (
      target_type = 'program'
      AND (
        EXISTS (
          SELECT 1 FROM public.buyback_programs p
          WHERE p.id = cancellation_requests.program_id
            AND p.supplier_id = auth.uid()
        )
        OR EXISTS (
          SELECT 1 FROM public.buyback_project_applications a
          WHERE a.program_id = cancellation_requests.program_id
            AND a.farmer_id = auth.uid()
        )
      )
    )
    OR (
      target_type = 'application'
      AND EXISTS (
        SELECT 1 FROM public.buyback_project_applications a
        WHERE a.id = cancellation_requests.application_id
          AND auth.uid() IN (a.farmer_id, a.supplier_id)
      )
    )
  );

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
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_review_cancellation: admin role required'
      USING ERRCODE = '42501';
  END IF;
  IF p_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Decision must be approve or reject.'
      USING ERRCODE = '22023';
  END IF;
  IF p_decision = 'reject' AND v_notes IS NULL THEN
    RAISE EXCEPTION 'Give a reason when rejecting a cancellation request.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_req
  FROM public.cancellation_requests
  WHERE id = p_request_id AND target_type IN ('program', 'application')
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cancellation request not found.' USING ERRCODE = 'P0002';
  END IF;
  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'This request has already been %.', v_req.status
      USING ERRCODE = '22023';
  END IF;

  IF p_decision = 'approve' THEN
    IF v_req.target_type = 'program' THEN
      UPDATE public.buyback_programs
      SET status = 'closed', updated_at = NOW()
      WHERE id = v_req.program_id;
      v_target_id := v_req.program_id;
    ELSE
      UPDATE public.buyback_project_applications
      SET status = 'cancelled', updated_at = NOW()
      WHERE id = v_req.application_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Project application was not found.'
          USING ERRCODE = 'P0002';
      END IF;
      v_target_id := v_req.application_id;
    END IF;
  ELSE
    v_target_id := COALESCE(v_req.program_id, v_req.application_id);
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

  RETURN to_jsonb(v_req);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_cancellation_requests(p_status TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_cancellation_requests: admin role required'
      USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(x ORDER BY (x->>'status') = 'pending' DESC, x->>'created_at' DESC)
    FROM (
      SELECT jsonb_build_object(
        'id', cr.id,
        'request_code', cr.request_code,
        'target_type', cr.target_type,
        'program_id', COALESCE(cr.program_id, a.program_id),
        'application_id', cr.application_id,
        'status', cr.status,
        'reason', cr.reason,
        'admin_notes', cr.admin_notes,
        'created_at', cr.created_at,
        'reviewed_at', cr.reviewed_at,
        'requester_role', cr.requester_role,
        'requester_name', COALESCE(rq.full_name, rq.farm_name),
        'reviewer_name', rv.full_name,
        'target_code', p.program_code,
        'target_status', CASE WHEN cr.target_type = 'application' THEN a.status ELSE p.status END,
        'crop_name', p.crop_name,
        'supplier_name', COALESCE(sp.full_name, sp.farm_name),
        'unit', p.unit,
        'price', p.buyback_price
      ) AS x
      FROM public.cancellation_requests cr
      LEFT JOIN public.buyback_project_applications a ON a.id = cr.application_id
      LEFT JOIN public.buyback_programs p ON p.id = COALESCE(cr.program_id, a.program_id)
      LEFT JOIN public.profiles rq ON rq.id = cr.requested_by
      LEFT JOIN public.profiles rv ON rv.id = cr.reviewed_by
      LEFT JOIN public.profiles sp ON sp.id = p.supplier_id
      WHERE cr.target_type IN ('program', 'application')
        AND (p_status IS NULL OR cr.status = p_status)
    ) t
  ), '[]'::JSONB);
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_farmer_buyback_project_application(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_farmer_buyback_project_application(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.request_buyback_cancellation(TEXT, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_buyback_cancellation(TEXT, UUID, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.withdraw_cancellation_request(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.withdraw_cancellation_request(UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_review_cancellation(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_cancellation(UUID, TEXT, TEXT) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_cancellation_requests(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_cancellation_requests(TEXT) TO authenticated;
