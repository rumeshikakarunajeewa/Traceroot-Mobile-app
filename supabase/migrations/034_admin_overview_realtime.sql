-- ─────────────────────────────────────────────────────────────────
-- TraceRoot Migration: 034_admin_overview_realtime.sql
-- Description: Live data for the Admin Overview screen.
--   1. admin_overview_snapshot(): one round trip returning every number and
--      short list the Overview screen shows. SECURITY DEFINER so counts are
--      platform-wide, guarded by public.is_admin().
--   2. Adds the tables the Overview watches to the supabase_realtime
--      publication so the app can refetch the snapshot when they change.
-- ─────────────────────────────────────────────────────────────────

-- 1. OVERVIEW SNAPSHOT RPC
-- p_since: start of "today" in the admin's local time zone (sent by the app),
--          used for the "Records Today" figure.
CREATE OR REPLACE FUNCTION public.admin_overview_snapshot(
  p_since TIMESTAMPTZ DEFAULT date_trunc('day', NOW()),
  p_recent_limit INT DEFAULT 3,
  p_pending_limit INT DEFAULT 3
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result JSONB;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_overview_snapshot: admin role required'
      USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'generated_at', NOW(),
    'stats', jsonb_build_object(
      'farmers',               (SELECT COUNT(*) FROM profiles WHERE role = 'farmer'),
      'buyers',                (SELECT COUNT(*) FROM profiles WHERE role = 'buyer'),
      'suppliers',             (SELECT COUNT(*) FROM profiles WHERE role = 'supplier'),
      'records',               (SELECT COUNT(*) FROM cultivation_records),
      'records_today',         (SELECT COUNT(*) FROM cultivation_records WHERE recorded_at >= p_since),
      'active_journeys',       (SELECT COUNT(*) FROM harvests WHERE status = 'active'),
      'active_contracts',      (SELECT COUNT(*) FROM buyback_agreements WHERE status = 'active'),
      'listed_harvests',       (SELECT COUNT(*) FROM harvests WHERE is_listed = TRUE),
      'pending_verifications', (SELECT COUNT(*) FROM verification_requests WHERE status = 'pending'),
      'open_disputes',         (SELECT COUNT(*) FROM disputes WHERE status IN ('open', 'under_investigation'))
    ),
    'recent_records', COALESCE((
      SELECT jsonb_agg(r ORDER BY r.recorded_at DESC)
      FROM (
        SELECT
          cr.id,
          cr.trace_id,
          cr.stage,
          cr.activity_type,
          cr.photo_url,
          cr.recorded_at,
          COALESCE(cr.is_correction, FALSE) AS is_correction,
          h.crop_name,
          COALESCE(p.full_name, p.farm_name) AS farmer_name
        FROM cultivation_records cr
        LEFT JOIN harvests h ON h.id = cr.harvest_id
        LEFT JOIN profiles p ON p.id = cr.farmer_id
        ORDER BY cr.recorded_at DESC
        LIMIT GREATEST(p_recent_limit, 0)
      ) r
    ), '[]'::jsonb),
    'pending_verifications', COALESCE((
      SELECT jsonb_agg(v ORDER BY v.submitted_at ASC)
      FROM (
        SELECT
          vr.id,
          vr.user_id,
          vr.role,
          vr.document_type,
          vr.submitted_at,
          COALESCE(p.farm_name, p.full_name) AS user_name,
          p.district
        FROM verification_requests vr
        LEFT JOIN profiles p ON p.id = vr.user_id
        WHERE vr.status = 'pending'
        ORDER BY vr.submitted_at ASC
        LIMIT GREATEST(p_pending_limit, 0)
      ) v
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_overview_snapshot(TIMESTAMPTZ, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_overview_snapshot(TIMESTAMPTZ, INT, INT) TO authenticated;

-- Supports the "Records Today" and recent-records lookups.
CREATE INDEX IF NOT EXISTS idx_cultivation_records_recorded_at
  ON public.cultivation_records (recorded_at DESC);

-- 2. REALTIME PUBLICATION
-- orders, harvests and profiles (id, full_name) are already published by
-- earlier migrations; profiles is left as-is so its column list is preserved.
-- Realtime still applies RLS: admins receive these events through the existing
-- admin SELECT policies (migrations 011 and 018).
DO $$
DECLARE
  t TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY ARRAY[
      'harvests',
      'cultivation_records',
      'buyback_agreements',
      'verification_requests',
      'disputes'
    ]
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
      END IF;
    END LOOP;
  END IF;
END $$;
