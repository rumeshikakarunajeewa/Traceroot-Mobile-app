-- ─────────────────────────────────────────────────────────────────
-- TraceRoot Migration: 042_buyback_cancellation_approval.sql
-- Description: Admin approval for cancelling a buy-back agreement or program
--              once it has started.
--
--   "Started" means:
--     • agreement: the farmer has accepted it (status = 'active').
--     • program:   it is published (status = 'active') and at least one farmer
--                  has accepted an agreement under it.
--
--   Before that, nothing changes: a supplier can still withdraw a pending
--   offer, a farmer can still reject one, and a program can still be moved to
--   draft or deleted.
--
--   After that, neither the farmer nor the supplier can cancel directly. They
--   submit a cancellation request with a reason; an admin approves or rejects
--   it. Approving a program cancellation closes the program and cancels every
--   open agreement under it.
--
--   1. cancellation_requests table (+ RLS, realtime)
--   2. Triggers that block direct cancellation of started agreements/programs
--   3. RPCs: request_buyback_cancellation, withdraw_cancellation_request,
--            admin_review_cancellation, admin_cancellation_requests
-- ─────────────────────────────────────────────────────────────────

-- 1. CANCELLATION REQUESTS ─────────────────────────────────────────
CREATE SEQUENCE IF NOT EXISTS cancellation_request_seq START WITH 1 INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS public.cancellation_requests (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_code   TEXT UNIQUE NOT NULL
                 DEFAULT ('CR-' || LPAD(nextval('cancellation_request_seq')::TEXT, 4, '0')),
  target_type    TEXT NOT NULL CHECK (target_type IN ('agreement', 'program')),
  agreement_id   UUID REFERENCES public.buyback_agreements(id) ON DELETE CASCADE,
  program_id     UUID REFERENCES public.buyback_programs(id) ON DELETE CASCADE,
  requested_by   UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  requester_role TEXT NOT NULL CHECK (requester_role IN ('farmer', 'supplier')),
  reason         TEXT NOT NULL CHECK (char_length(btrim(reason)) >= 10),
  status         TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
  reviewed_by    UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  admin_notes    TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at    TIMESTAMPTZ,
  CONSTRAINT cancellation_target_matches CHECK (
    (target_type = 'agreement' AND agreement_id IS NOT NULL AND program_id IS NULL)
    OR (target_type = 'program' AND program_id IS NOT NULL AND agreement_id IS NULL)
  )
);

-- Only one open request per agreement / program at a time.
CREATE UNIQUE INDEX IF NOT EXISTS uq_cancellation_pending_agreement
  ON public.cancellation_requests (agreement_id) WHERE status = 'pending';
CREATE UNIQUE INDEX IF NOT EXISTS uq_cancellation_pending_program
  ON public.cancellation_requests (program_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_cancellation_requests_status_created
  ON public.cancellation_requests (status, created_at DESC);

ALTER TABLE public.cancellation_requests ENABLE ROW LEVEL SECURITY;

-- Read: admins, the requester, and every party to the agreement / program.
-- No insert/update/delete policies: all writes go through the RPCs below.
DROP POLICY IF EXISTS "Parties and admins view cancellation requests" ON public.cancellation_requests;
CREATE POLICY "Parties and admins view cancellation requests"
  ON public.cancellation_requests FOR SELECT
  USING (
    public.is_admin()
    OR requested_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.buyback_agreements a
      WHERE a.id = cancellation_requests.agreement_id
        AND auth.uid() IN (a.supplier_id, a.farmer_id)
    )
    OR EXISTS (
      SELECT 1 FROM public.buyback_programs p
      WHERE p.id = cancellation_requests.program_id
        AND p.supplier_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.buyback_agreements a
      WHERE a.program_id = cancellation_requests.program_id
        AND a.farmer_id = auth.uid()
    )
  );

-- 2. BLOCK DIRECT CANCELLATION ONCE STARTED ───────────────────────
CREATE OR REPLACE FUNCTION public.enforce_agreement_cancellation_approval()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.status = 'active'
     AND NEW.status IN ('cancelled', 'rejected', 'pending')
     AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'This buy-back agreement has started. Submit a cancellation request for admin approval.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_agreement_cancellation_approval ON public.buyback_agreements;
CREATE TRIGGER trg_agreement_cancellation_approval
  BEFORE UPDATE OF status ON public.buyback_agreements
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_agreement_cancellation_approval();

CREATE OR REPLACE FUNCTION public.buyback_program_has_started(p_program_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.buyback_programs p
    WHERE p.id = p_program_id
      AND p.status = 'active'
      AND EXISTS (
        SELECT 1 FROM public.buyback_agreements a
        WHERE a.program_id = p.id AND a.status = 'active'
      )
  );
$$;

GRANT EXECUTE ON FUNCTION public.buyback_program_has_started(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_program_cancellation_approval()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_admin() OR NOT public.buyback_program_has_started(OLD.id) THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'This buy-back program has started. Submit a cancellation request for admin approval.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'This buy-back program has started and cannot be closed or moved to draft. Submit a cancellation request for admin approval.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_program_cancellation_approval ON public.buyback_programs;
CREATE TRIGGER trg_program_cancellation_approval
  BEFORE UPDATE OF status OR DELETE ON public.buyback_programs
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_program_cancellation_approval();

-- 3a. REQUEST A CANCELLATION (farmer or supplier) ─────────────────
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
  v_role TEXT;
  v_agreement public.buyback_agreements%ROWTYPE;
  v_program public.buyback_programs%ROWTYPE;
  v_row public.cancellation_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in to request a cancellation.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_reason) < 10 THEN
    RAISE EXCEPTION 'Please give a reason of at least 10 characters.' USING ERRCODE = '22023';
  END IF;

  IF p_target_type = 'agreement' THEN
    SELECT * INTO v_agreement FROM public.buyback_agreements WHERE id = p_target_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Agreement not found.' USING ERRCODE = 'P0002';
    END IF;

    IF v_uid = v_agreement.supplier_id THEN
      v_role := 'supplier';
    ELSIF v_uid = v_agreement.farmer_id THEN
      v_role := 'farmer';
    ELSE
      RAISE EXCEPTION 'Only the farmer or supplier on this agreement can request its cancellation.'
        USING ERRCODE = '42501';
    END IF;

    IF v_agreement.status = 'pending' THEN
      RAISE EXCEPTION 'This agreement has not started yet: the supplier can withdraw it or the farmer can reject it directly.'
        USING ERRCODE = '22023';
    ELSIF v_agreement.status <> 'active' THEN
      RAISE EXCEPTION 'Only an active agreement can be cancelled (this one is %).', v_agreement.status
        USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.cancellation_requests (target_type, agreement_id, requested_by, requester_role, reason)
    VALUES ('agreement', v_agreement.id, v_uid, v_role, v_reason)
    RETURNING * INTO v_row;

  ELSIF p_target_type = 'program' THEN
    SELECT * INTO v_program FROM public.buyback_programs WHERE id = p_target_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Program not found.' USING ERRCODE = 'P0002';
    END IF;
    IF v_uid <> v_program.supplier_id THEN
      RAISE EXCEPTION 'Only the supplier who published this program can request its cancellation.'
        USING ERRCODE = '42501';
    END IF;
    IF NOT public.buyback_program_has_started(v_program.id) THEN
      RAISE EXCEPTION 'This program has not started yet (no farmer has accepted an agreement), so you can move it to draft or delete it directly.'
        USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.cancellation_requests (target_type, program_id, requested_by, requester_role, reason)
    VALUES ('program', v_program.id, v_uid, 'supplier', v_reason)
    RETURNING * INTO v_row;

  ELSE
    RAISE EXCEPTION 'Unknown cancellation target %.', p_target_type USING ERRCODE = '22023';
  END IF;

  RETURN to_jsonb(v_row);
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'A cancellation request is already waiting for admin review.' USING ERRCODE = '23505';
END;
$$;

REVOKE ALL ON FUNCTION public.request_buyback_cancellation(TEXT, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_buyback_cancellation(TEXT, UUID, TEXT) TO authenticated;

-- 3b. WITHDRAW OWN PENDING REQUEST ─────────────────────────────────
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
  WHERE id = p_request_id AND requested_by = auth.uid() AND status = 'pending'
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only your own pending request can be withdrawn.' USING ERRCODE = '42501';
  END IF;
  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.withdraw_cancellation_request(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.withdraw_cancellation_request(UUID) TO authenticated;

-- 3c. ADMIN DECISION ───────────────────────────────────────────────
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
  v_cancelled INT := 0;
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

  SELECT * INTO v_req FROM public.cancellation_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cancellation request not found.' USING ERRCODE = 'P0002';
  END IF;
  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'This request has already been %.', v_req.status USING ERRCODE = '22023';
  END IF;

  IF p_decision = 'approve' THEN
    IF v_req.target_type = 'agreement' THEN
      UPDATE public.buyback_agreements
      SET status = 'cancelled', updated_at = NOW()
      WHERE id = v_req.agreement_id AND status IN ('pending', 'active');
      GET DIAGNOSTICS v_cancelled = ROW_COUNT;
    ELSE
      UPDATE public.buyback_programs
      SET status = 'closed', updated_at = NOW()
      WHERE id = v_req.program_id;

      UPDATE public.buyback_agreements
      SET status = 'cancelled', updated_at = NOW()
      WHERE program_id = v_req.program_id AND status IN ('pending', 'active');
      GET DIAGNOSTICS v_cancelled = ROW_COUNT;

      -- Open requests on agreements of this program are settled by this decision.
      UPDATE public.cancellation_requests
      SET status = 'approved', reviewed_by = v_admin, reviewed_at = NOW(),
          admin_notes = 'Settled by approval of program cancellation ' || v_req.request_code
      WHERE status = 'pending'
        AND agreement_id IN (SELECT id FROM public.buyback_agreements WHERE program_id = v_req.program_id);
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
    CASE WHEN v_req.target_type = 'agreement' THEN 'buyback_agreements' ELSE 'buyback_programs' END,
    COALESCE(v_req.agreement_id, v_req.program_id)::TEXT,
    jsonb_build_object(
      'request_code', v_req.request_code,
      'requester_role', v_req.requester_role,
      'reason', v_req.reason,
      'admin_notes', v_notes,
      'agreements_cancelled', v_cancelled
    )
  );

  RETURN to_jsonb(v_req) || jsonb_build_object('agreements_cancelled', v_cancelled);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_cancellation(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_cancellation(UUID, TEXT, TEXT) TO authenticated;

-- 3d. ADMIN LIST WITH DETAILS ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_cancellation_requests(p_status TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_cancellation_requests: admin role required' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(x ORDER BY (x->>'status') = 'pending' DESC, x->>'created_at' DESC)
    FROM (
      SELECT jsonb_build_object(
        'id', cr.id,
        'request_code', cr.request_code,
        'target_type', cr.target_type,
        'agreement_id', cr.agreement_id,
        'program_id', cr.program_id,
        'status', cr.status,
        'reason', cr.reason,
        'admin_notes', cr.admin_notes,
        'created_at', cr.created_at,
        'reviewed_at', cr.reviewed_at,
        'requester_role', cr.requester_role,
        'requester_name', COALESCE(rq.full_name, rq.farm_name),
        'reviewer_name', rv.full_name,
        'target_code', COALESCE(a.agreement_code, p.program_code),
        'target_status', COALESCE(a.status, p.status),
        'crop_name', COALESCE(a.crop_name, p.crop_name),
        'supplier_name', COALESCE(sp.full_name, sp.farm_name),
        'farmer_name', COALESCE(fp.full_name, fp.farm_name),
        'quantity', a.target_quantity,
        'unit', COALESCE(a.unit, p.unit),
        'price', COALESCE(a.agreed_price, p.buyback_price),
        'value', a.total_commitment,
        'deadline', a.deadline,
        'program_active_agreements', (
          SELECT COUNT(*) FROM public.buyback_agreements pa
          WHERE pa.program_id = cr.program_id AND pa.status = 'active'
        ),
        'program_open_agreements', (
          SELECT COUNT(*) FROM public.buyback_agreements pa
          WHERE pa.program_id = cr.program_id AND pa.status IN ('pending', 'active')
        ),
        'program_value', (
          SELECT COALESCE(SUM(pa.total_commitment), 0) FROM public.buyback_agreements pa
          WHERE pa.program_id = cr.program_id AND pa.status = 'active'
        )
      ) AS x
      FROM public.cancellation_requests cr
      LEFT JOIN public.profiles rq ON rq.id = cr.requested_by
      LEFT JOIN public.profiles rv ON rv.id = cr.reviewed_by
      LEFT JOIN public.buyback_agreements a ON a.id = cr.agreement_id
      LEFT JOIN public.buyback_programs p ON p.id = cr.program_id
      LEFT JOIN public.profiles sp ON sp.id = COALESCE(a.supplier_id, p.supplier_id)
      LEFT JOIN public.profiles fp ON fp.id = a.farmer_id
      WHERE p_status IS NULL OR cr.status = p_status
    ) t
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_cancellation_requests(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_cancellation_requests(TEXT) TO authenticated;

-- 4. REALTIME ──────────────────────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'cancellation_requests'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.cancellation_requests;
  END IF;
END $$;
