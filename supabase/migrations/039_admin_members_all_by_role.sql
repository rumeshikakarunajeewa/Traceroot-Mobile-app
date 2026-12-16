-- ─────────────────────────────────────────────────────────────────
-- TraceRoot Migration: 039_admin_members_all_by_role.sql
-- Description: Admin Users "All members" shows every user, grouped into
--   farmers, buyers and suppliers.
--   Replaces admin_members() (migration 037):
--     - p_limit NULL (the new default) returns every matching member; the
--       previous version capped the list at 100 (max 500).
--     - Members are ordered by role, then most recently active.
--     - Adds 'matched_by_role' counts for the group headers.
--     - Adds business_name (buyer / supplier company, farmer's farm name
--       from farmer_profiles) and includes it in search.
--   Dropped and recreated (not CREATE OR REPLACE) because a parameter
--   default changes.
-- ─────────────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.admin_members(TEXT, TEXT, INT);

CREATE FUNCTION public.admin_members(
  p_role TEXT DEFAULT NULL,
  p_search TEXT DEFAULT NULL,
  p_limit INT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT := NULLIF(NULLIF(TRIM(COALESCE(p_role, '')), ''), 'all');
  v_search TEXT := NULLIF(TRIM(COALESCE(p_search, '')), '');
  -- NULL or <= 0 means no limit (LIMIT NULL returns all rows).
  v_limit INT := CASE WHEN p_limit IS NULL OR p_limit <= 0 THEN NULL ELSE p_limit END;
  v_result JSONB;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_members: admin role required'
      USING ERRCODE = '42501';
  END IF;

  WITH base AS (
    SELECT
      p.*,
      NULLIF(TRIM(COALESCE(bp.company_name, sp.company_name, fp.farm_name, '')), '') AS business_name
    FROM profiles p
    LEFT JOIN farmer_profiles fp   ON p.role = 'farmer'   AND fp.id = p.id
    LEFT JOIN buyer_profiles bp    ON p.role = 'buyer'    AND bp.id = p.id
    LEFT JOIN supplier_profiles sp ON p.role = 'supplier' AND sp.id = p.id
    WHERE p.role IN ('farmer', 'buyer', 'supplier')
  ),
  matched AS (
    SELECT b.*
    FROM base b
    WHERE (v_role IS NULL OR b.role = v_role)
      AND (
        v_search IS NULL
        OR b.full_name ILIKE '%' || v_search || '%'
        OR b.farm_name ILIKE '%' || v_search || '%'
        OR b.business_name ILIKE '%' || v_search || '%'
        OR b.district ILIKE '%' || v_search || '%'
        OR b.province ILIKE '%' || v_search || '%'
        OR b.email ILIKE '%' || v_search || '%'
        OR b.phone ILIKE '%' || v_search || '%'
      )
  ),
  enriched AS (
    SELECT
      m.id,
      m.role,
      m.full_name,
      m.farm_name,
      m.business_name,
      m.email,
      m.phone,
      m.district,
      m.province,
      m.avatar_url,
      COALESCE(m.is_verified, FALSE) AS is_verified,
      m.created_at,
      u.last_sign_in_at,
      GREATEST(
        m.created_at,
        m.updated_at,
        u.last_sign_in_at,
        (SELECT MAX(recorded_at) FROM cultivation_records WHERE farmer_id = m.id),
        (SELECT MAX(created_at) FROM harvests WHERE farmer_id = m.id),
        (SELECT MAX(created_at) FROM orders WHERE buyer_id = m.id OR farmer_id = m.id),
        (SELECT MAX(created_at) FROM supplier_orders WHERE supplier_id = m.id OR farmer_id = m.id),
        (SELECT MAX(COALESCE(updated_at, created_at)) FROM buyback_agreements WHERE supplier_id = m.id OR farmer_id = m.id),
        (SELECT MAX(COALESCE(updated_at, created_at)) FROM buyback_programs WHERE supplier_id = m.id),
        (SELECT MAX(created_at) FROM catalogue_items WHERE supplier_id = m.id),
        (SELECT MAX(GREATEST(submitted_at, reviewed_at)) FROM verification_requests WHERE user_id = m.id)
      ) AS last_activity_at,
      EXISTS (
        SELECT 1 FROM verification_requests vr WHERE vr.user_id = m.id AND vr.status = 'pending'
      ) AS has_pending_verification,
      CASE m.role WHEN 'farmer' THEN 1 WHEN 'buyer' THEN 2 ELSE 3 END AS role_order
    FROM matched m
    LEFT JOIN auth.users u ON u.id = m.id
  )
  SELECT jsonb_build_object(
    'generated_at', NOW(),
    'counts', (
      SELECT jsonb_build_object(
        'total',     COUNT(*),
        'farmers',   COUNT(*) FILTER (WHERE role = 'farmer'),
        'buyers',    COUNT(*) FILTER (WHERE role = 'buyer'),
        'suppliers', COUNT(*) FILTER (WHERE role = 'supplier'),
        'verified',  COUNT(*) FILTER (WHERE is_verified = TRUE),
        'joined_7d', COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')
      )
      FROM base
    ),
    'matched', (SELECT COUNT(*) FROM matched),
    'matched_by_role', (
      SELECT jsonb_build_object(
        'farmer',   COUNT(*) FILTER (WHERE role = 'farmer'),
        'buyer',    COUNT(*) FILTER (WHERE role = 'buyer'),
        'supplier', COUNT(*) FILTER (WHERE role = 'supplier')
      )
      FROM matched
    ),
    'members', COALESCE((
      SELECT jsonb_agg(to_jsonb(e) - 'role_order' ORDER BY e.role_order, e.last_activity_at DESC NULLS LAST)
      FROM (
        SELECT * FROM enriched
        ORDER BY role_order, last_activity_at DESC NULLS LAST
        LIMIT v_limit
      ) e
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_members(TEXT, TEXT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_members(TEXT, TEXT, INT) TO authenticated;

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles (role);

NOTIFY pgrst, 'reload schema';
