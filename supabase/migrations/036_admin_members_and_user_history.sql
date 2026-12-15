-- ─────────────────────────────────────────────────────────────────
-- TraceRoot Migration: 036_admin_members_and_user_history.sql
-- Description: Live data for the Admin Users screen.
--   1. admin_members(): role counts plus the member list (search / role
--      filter), each with last sign-in and last activity time.
--   2. admin_user_history(): one member's activity timeline, merged from
--      every table that records something they did (or that was done to
--      their account by an admin).
--   Both are SECURITY DEFINER (they read auth.users and other users' rows)
--   and guarded by public.is_admin().
--   3. Adds admin_audit_logs to the realtime publication so admin actions on
--      an account refresh the screen (profiles and the activity tables are
--      already published by migrations 033-035).
-- ─────────────────────────────────────────────────────────────────

-- 1. MEMBER LIST
CREATE OR REPLACE FUNCTION public.admin_members(
  p_role TEXT DEFAULT NULL,
  p_search TEXT DEFAULT NULL,
  p_limit INT DEFAULT 100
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
  v_limit INT := LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500);
  v_result JSONB;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_members: admin role required'
      USING ERRCODE = '42501';
  END IF;

  WITH matched AS (
    SELECT p.*
    FROM profiles p
    WHERE p.role IN ('farmer', 'buyer', 'supplier')
      AND (v_role IS NULL OR p.role = v_role)
      AND (
        v_search IS NULL
        OR p.full_name ILIKE '%' || v_search || '%'
        OR p.farm_name ILIKE '%' || v_search || '%'
        OR p.district ILIKE '%' || v_search || '%'
        OR p.province ILIKE '%' || v_search || '%'
        OR p.email ILIKE '%' || v_search || '%'
        OR p.phone ILIKE '%' || v_search || '%'
      )
  ),
  enriched AS (
    SELECT
      m.id,
      m.role,
      m.full_name,
      m.farm_name,
      m.email,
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
      ) AS has_pending_verification
    FROM matched m
    LEFT JOIN auth.users u ON u.id = m.id
  )
  SELECT jsonb_build_object(
    'generated_at', NOW(),
    'counts', (
      SELECT jsonb_build_object(
        'total',          COUNT(*),
        'farmers',        COUNT(*) FILTER (WHERE role = 'farmer'),
        'buyers',         COUNT(*) FILTER (WHERE role = 'buyer'),
        'suppliers',      COUNT(*) FILTER (WHERE role = 'supplier'),
        'verified',       COUNT(*) FILTER (WHERE is_verified = TRUE),
        'joined_7d',      COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')
      )
      FROM profiles
      WHERE role IN ('farmer', 'buyer', 'supplier')
    ),
    'matched', (SELECT COUNT(*) FROM matched),
    'members', COALESCE((
      SELECT jsonb_agg(to_jsonb(e) ORDER BY e.last_activity_at DESC NULLS LAST)
      FROM (
        SELECT * FROM enriched
        ORDER BY last_activity_at DESC NULLS LAST
        LIMIT v_limit
      ) e
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_members(TEXT, TEXT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_members(TEXT, TEXT, INT) TO authenticated;

-- 2. ONE MEMBER'S HISTORY
-- Each event: kind, title, detail, status, amount, at. Newest first.
CREATE OR REPLACE FUNCTION public.admin_user_history(
  p_user_id UUID,
  p_limit INT DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit INT := LEAST(GREATEST(COALESCE(p_limit, 30), 1), 200);
  v_result JSONB;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_user_history: admin role required'
      USING ERRCODE = '42501';
  END IF;

  WITH events AS (
    -- Account
    SELECT 'account'::TEXT AS kind, 'Joined TraceRoot as ' || p.role AS title,
           NULL::TEXT AS detail, NULL::TEXT AS status, NULL::NUMERIC AS amount, p.created_at AS at
    FROM profiles p WHERE p.id = p_user_id

    UNION ALL
    SELECT 'account', 'Updated profile', NULL, NULL, NULL, p.updated_at
    FROM profiles p
    WHERE p.id = p_user_id AND p.updated_at > p.created_at + INTERVAL '1 minute'

    UNION ALL
    SELECT 'sign_in', 'Signed in', NULL, NULL, NULL, u.last_sign_in_at
    FROM auth.users u WHERE u.id = p_user_id AND u.last_sign_in_at IS NOT NULL

    -- Verification
    UNION ALL
    SELECT 'verification', 'Submitted ' || REPLACE(vr.document_type, '_', ' ') || ' for verification',
           vr.document_number, 'pending', NULL, vr.submitted_at
    FROM verification_requests vr WHERE vr.user_id = p_user_id

    UNION ALL
    SELECT 'verification', 'Verification ' || REPLACE(vr.status, '_', ' '),
           vr.reviewer_notes, vr.status, NULL, vr.reviewed_at
    FROM verification_requests vr
    WHERE vr.user_id = p_user_id AND vr.reviewed_at IS NOT NULL

    -- Farmer
    UNION ALL
    SELECT * FROM (
      SELECT 'harvest', 'Started ' || h.crop_name || ' journey',
             REPLACE(h.current_stage, '_', ' '), h.status, NULL::NUMERIC, h.created_at
      FROM harvests h WHERE h.farmer_id = p_user_id
      ORDER BY h.created_at DESC NULLS LAST LIMIT v_limit
    ) h

    UNION ALL
    SELECT * FROM (
      SELECT 'record', INITCAP(REPLACE(cr.activity_type, '_', ' ')) || ' recorded',
             CONCAT_WS(' • ', hv.crop_name, cr.trace_id),
             CASE WHEN COALESCE(cr.is_correction, FALSE) THEN 'correction' ELSE REPLACE(cr.stage, '_', ' ') END,
             NULL::NUMERIC, cr.recorded_at
      FROM cultivation_records cr
      LEFT JOIN harvests hv ON hv.id = cr.harvest_id
      WHERE cr.farmer_id = p_user_id
      ORDER BY cr.recorded_at DESC LIMIT v_limit
    ) r

    -- Buyer / farmer marketplace orders
    UNION ALL
    SELECT * FROM (
      SELECT 'order',
             CASE WHEN o.buyer_id = p_user_id THEN 'Placed order ' ELSE 'Received order ' END || o.id,
             hv.crop_name, o.status, o.total_price, o.created_at
      FROM orders o
      LEFT JOIN harvests hv ON hv.id = o.crop_id
      WHERE o.buyer_id = p_user_id OR o.farmer_id = p_user_id
      ORDER BY o.created_at DESC NULLS LAST LIMIT v_limit
    ) o

    -- Supplier input orders
    UNION ALL
    SELECT * FROM (
      SELECT 'supplier_order',
             CASE WHEN so.supplier_id = p_user_id THEN 'Received input order' ELSE 'Ordered farm inputs' END,
             NULL::TEXT, so.status, so.total_amount, so.created_at
      FROM supplier_orders so
      WHERE so.supplier_id = p_user_id OR so.farmer_id = p_user_id
      ORDER BY so.created_at DESC NULLS LAST LIMIT v_limit
    ) so

    -- Buy-back
    UNION ALL
    SELECT * FROM (
      SELECT 'buyback',
             CASE WHEN ba.supplier_id = p_user_id THEN 'Offered buy-back for ' ELSE 'Buy-back offer for ' END || ba.crop_name,
             ba.agreement_code, ba.status, ba.total_commitment, COALESCE(ba.updated_at, ba.created_at)
      FROM buyback_agreements ba
      WHERE ba.supplier_id = p_user_id OR ba.farmer_id = p_user_id
      ORDER BY COALESCE(ba.updated_at, ba.created_at) DESC NULLS LAST LIMIT v_limit
    ) ba

    UNION ALL
    SELECT * FROM (
      SELECT 'program', 'Buy-back program for ' || bp.crop_name,
             bp.program_code, bp.status, NULL::NUMERIC, COALESCE(bp.updated_at, bp.created_at)
      FROM buyback_programs bp WHERE bp.supplier_id = p_user_id
      ORDER BY COALESCE(bp.updated_at, bp.created_at) DESC NULLS LAST LIMIT v_limit
    ) bp

    UNION ALL
    SELECT * FROM (
      SELECT 'catalogue', 'Added ' || ci.name || ' to catalogue',
             ci.category, CASE WHEN ci.is_available IS FALSE THEN 'unavailable' ELSE 'available' END,
             ci.price, ci.created_at
      FROM catalogue_items ci WHERE ci.supplier_id = p_user_id
      ORDER BY ci.created_at DESC NULLS LAST LIMIT v_limit
    ) ci

    -- Disputes
    UNION ALL
    SELECT * FROM (
      SELECT 'dispute',
             CASE WHEN d.reporter_id = p_user_id THEN 'Raised dispute ' ELSE 'Dispute filed against them ' END || d.dispute_code,
             REPLACE(d.category, '_', ' '), d.status, NULL::NUMERIC, d.created_at
      FROM disputes d
      WHERE d.reporter_id = p_user_id OR d.respondent_id = p_user_id
      ORDER BY d.created_at DESC NULLS LAST LIMIT v_limit
    ) d

    -- Admin actions on this account
    UNION ALL
    SELECT * FROM (
      SELECT 'admin', 'Admin: ' || REPLACE(al.action, '_', ' '),
             NULL::TEXT, NULL::TEXT, NULL::NUMERIC, al.created_at
      FROM admin_audit_logs al
      WHERE al.target_id = p_user_id::TEXT
      ORDER BY al.created_at DESC NULLS LAST LIMIT v_limit
    ) al
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(e) ORDER BY e.at DESC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT * FROM events WHERE at IS NOT NULL ORDER BY at DESC LIMIT v_limit
  ) e;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_user_history(UUID, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_user_history(UUID, INT) TO authenticated;

-- Lookups used by the per-member subqueries above.
CREATE INDEX IF NOT EXISTS idx_cultivation_records_farmer_recorded ON public.cultivation_records (farmer_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_buyer_id ON public.orders (buyer_id);
CREATE INDEX IF NOT EXISTS idx_orders_farmer_id ON public.orders (farmer_id);
CREATE INDEX IF NOT EXISTS idx_supplier_orders_supplier_id ON public.supplier_orders (supplier_id);
CREATE INDEX IF NOT EXISTS idx_supplier_orders_farmer_id ON public.supplier_orders (farmer_id);
CREATE INDEX IF NOT EXISTS idx_buyback_agreements_supplier_id ON public.buyback_agreements (supplier_id);
CREATE INDEX IF NOT EXISTS idx_buyback_agreements_farmer_id ON public.buyback_agreements (farmer_id);
CREATE INDEX IF NOT EXISTS idx_catalogue_items_supplier_id ON public.catalogue_items (supplier_id);

-- 3. REALTIME PUBLICATION
-- profiles was published with a column list (id, full_name) in an earlier
-- migration; it is left as-is. Admin audit logs are added so admin actions
-- on an account show up in its history immediately.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'admin_audit_logs'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.admin_audit_logs;
  END IF;
END $$;
