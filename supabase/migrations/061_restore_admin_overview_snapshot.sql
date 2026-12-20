-- Restore the Overview RPC independently of the two 047 migrations.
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
      'active_projects', (SELECT COUNT(*) FROM buyback_programs WHERE status = 'active'),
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

REVOKE ALL ON FUNCTION public.admin_overview_snapshot(timestamptz,int,int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_overview_snapshot(timestamptz,int,int) TO authenticated;
