-- Keep legacy records for audit, but allow only supplier verification going forward.
CREATE OR REPLACE FUNCTION public.guard_supplier_request()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM 'supplier' OR NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = NEW.user_id AND role = 'supplier'
  ) THEN
    RAISE EXCEPTION 'Only suppliers can request verification.' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.reviewed_by IS NOT NULL OR NEW.reviewed_at IS NOT NULL THEN
      RAISE EXCEPTION 'New requests must be pending.' USING ERRCODE = '23514';
    END IF;
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(NEW.user_id::text, 0));
    IF EXISTS (SELECT 1 FROM public.verification_requests
               WHERE user_id = NEW.user_id AND role = 'supplier' AND status = 'pending') THEN
      RAISE EXCEPTION 'A request is already pending.' USING ERRCODE = '23505';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_supplier_request() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS supplier_requests_only ON public.verification_requests;
CREATE TRIGGER supplier_requests_only BEFORE INSERT OR UPDATE OF status, role, user_id
ON public.verification_requests FOR EACH ROW EXECUTE FUNCTION public.guard_supplier_request();

CREATE OR REPLACE FUNCTION public.guard_supplier_badge()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF NEW.role IN ('farmer', 'buyer') AND NEW.is_verified THEN
    RAISE EXCEPTION 'Only suppliers can be verified.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS supplier_badges_only ON public.profiles;
CREATE TRIGGER supplier_badges_only BEFORE INSERT OR UPDATE OF is_verified
ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.guard_supplier_badge();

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
      'pending_verifications', (SELECT COUNT(*) FROM public.verification_requests vr
        JOIN public.profiles p ON p.id = vr.user_id
        WHERE vr.role = 'supplier' AND p.role = 'supplier' AND vr.status = 'pending'),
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
        WHERE vr.role = 'supplier' AND p.role = 'supplier' AND vr.status = 'pending'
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
