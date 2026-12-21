-- ─────────────────────────────────────────────────────────────────
-- TraceRoot Migration: 057_trace_qr_approval.sql
-- Description: Admin approval of farmer QR traceability codes.
--
--   pending ──admin──▶ approved ──admin──▶ revoked
--      │ admin ▶ rejected (reason required)
--
--   A farmer asks for a QR code for one farming journey (harvest). The QR
--   image is shown in the app, and the public trace page loads, only while
--   the latest request for that harvest is 'approved'.
--   After a rejection or revocation the farmer may request again.
-- ─────────────────────────────────────────────────────────────────

CREATE SEQUENCE IF NOT EXISTS trace_qr_request_seq START WITH 1 INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS public.trace_qr_requests (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_code TEXT UNIQUE NOT NULL
               DEFAULT ('QR-' || LPAD(nextval('trace_qr_request_seq')::TEXT, 4, '0')),
  harvest_id   UUID NOT NULL REFERENCES public.harvests(id) ON DELETE CASCADE,
  farmer_id    UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  trace_url    TEXT CHECK (trace_url IS NULL OR char_length(trace_url) <= 300),
  status       TEXT NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending', 'approved', 'rejected', 'revoked')),
  admin_notes  TEXT CHECK (admin_notes IS NULL OR char_length(admin_notes) <= 500),
  reviewed_by  UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at  TIMESTAMPTZ
);

-- At most one open (pending or approved) request per harvest.
CREATE UNIQUE INDEX IF NOT EXISTS uq_trace_qr_open_per_harvest
  ON public.trace_qr_requests (harvest_id) WHERE status IN ('pending', 'approved');
CREATE INDEX IF NOT EXISTS idx_trace_qr_status_created
  ON public.trace_qr_requests (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trace_qr_farmer
  ON public.trace_qr_requests (farmer_id, created_at DESC);

ALTER TABLE public.trace_qr_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trace_qr_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.trace_qr_requests TO authenticated;

DROP POLICY IF EXISTS "Farmer and admin read QR requests" ON public.trace_qr_requests;
CREATE POLICY "Farmer and admin read QR requests"
  ON public.trace_qr_requests FOR SELECT TO authenticated
  USING (farmer_id = auth.uid() OR public.is_admin());

-- Writes only through the RPCs below.

-- Farmer: ask for a QR code ────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.request_trace_qr(
  p_harvest_id UUID,
  p_trace_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_row public.trace_qr_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in to request a QR code.' USING ERRCODE = '42501';
  END IF;

  PERFORM 1 FROM public.harvests WHERE id = p_harvest_id AND farmer_id = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'You can only request QR codes for your own farming journeys.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_row FROM public.trace_qr_requests
  WHERE harvest_id = p_harvest_id AND status IN ('pending', 'approved')
  LIMIT 1;
  IF FOUND THEN
    RETURN to_jsonb(v_row);
  END IF;

  INSERT INTO public.trace_qr_requests (harvest_id, farmer_id, trace_url)
  VALUES (p_harvest_id, v_uid, NULLIF(left(btrim(COALESCE(p_trace_url, '')), 300), ''))
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

-- Admin: approve / reject / revoke ─────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_review_trace_qr(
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
  v_row public.trace_qr_requests%ROWTYPE;
  v_crop TEXT;
  v_new_status TEXT;
BEGIN
  IF v_admin IS NULL OR public.is_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'admin_review_trace_qr: admin role required' USING ERRCODE = '42501';
  END IF;
  IF p_decision NOT IN ('approve', 'reject', 'revoke') THEN
    RAISE EXCEPTION 'Decision must be approve, reject or revoke.' USING ERRCODE = '22023';
  END IF;
  IF p_decision IN ('reject', 'revoke') AND v_notes IS NULL THEN
    RAISE EXCEPTION 'Give a reason when rejecting or revoking a QR code.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row FROM public.trace_qr_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'QR request not found.' USING ERRCODE = 'P0002';
  END IF;

  IF p_decision IN ('approve', 'reject') AND v_row.status <> 'pending' THEN
    RAISE EXCEPTION 'This QR request has already been %.', v_row.status USING ERRCODE = '22023';
  END IF;
  IF p_decision = 'revoke' AND v_row.status <> 'approved' THEN
    RAISE EXCEPTION 'Only an approved QR code can be revoked.' USING ERRCODE = '22023';
  END IF;

  v_new_status := CASE p_decision
    WHEN 'approve' THEN 'approved'
    WHEN 'reject' THEN 'rejected'
    ELSE 'revoked'
  END;

  UPDATE public.trace_qr_requests
  SET status = v_new_status,
      admin_notes = v_notes,
      reviewed_by = v_admin,
      reviewed_at = NOW()
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  SELECT crop_name INTO v_crop FROM public.harvests WHERE id = v_row.harvest_id;

  INSERT INTO public.admin_audit_logs (admin_id, action, target_entity, target_id, details)
  VALUES (
    v_admin,
    'TRACE_QR_' || upper(v_new_status),
    'trace_qr_requests',
    v_row.id::TEXT,
    jsonb_build_object(
      'request_code', v_row.request_code,
      'harvest_id', v_row.harvest_id,
      'farmer_id', v_row.farmer_id,
      'admin_notes', v_notes
    )
  );

  INSERT INTO public.notifications (user_id, title, body, type, ref_id, ref_key)
  VALUES (
    v_row.farmer_id,
    'QR code ' || v_new_status,
    CASE v_new_status
      WHEN 'approved' THEN format('Your QR traceability code for %s is approved and ready to share.', COALESCE(v_crop, 'your crop'))
      ELSE format('Your QR traceability code for %s was %s. %s', COALESCE(v_crop, 'your crop'), v_new_status, COALESCE(v_notes, ''))
    END,
    'verification',
    v_row.harvest_id,
    'trace_qr:' || v_row.id::TEXT
  );

  RETURN to_jsonb(v_row);
END;
$$;

-- Public: is this journey's QR approved? ───────────────────────────
CREATE OR REPLACE FUNCTION public.trace_qr_status(p_harvest_id UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((
    SELECT status FROM public.trace_qr_requests
    WHERE harvest_id = p_harvest_id
    ORDER BY created_at DESC
    LIMIT 1
  ), 'none');
$$;

REVOKE ALL ON FUNCTION public.request_trace_qr(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_review_trace_qr(UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.trace_qr_status(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_trace_qr(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_review_trace_qr(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.trace_qr_status(UUID) TO anon, authenticated;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.trace_qr_requests;
EXCEPTION WHEN duplicate_object OR undefined_object THEN
  NULL;
END $$;
