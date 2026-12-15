-- ─────────────────────────────────────────────────────────────────
-- TraceRoot Migration: 038_admin_user_details.sql
-- Description: Full member details for the Admin Users screen.
--   1. admin_user_details(): everything stored about one member —
--      the whole profiles row, sign-in account facts from auth.users, the
--      whole role-specific row (farmer_profiles / buyer_profiles /
--      supplier_profiles), their latest verification request and activity
--      totals for their role. Rows are returned with to_jsonb() so columns
--      added by later migrations appear without changing this function.
--      SECURITY DEFINER (reads auth.users), guarded by public.is_admin().
--   2. Admin SELECT on the role-specific profile tables and adds them to the
--      realtime publication, so edits a member makes to their profile reach
--      the admin's screen live.
-- ─────────────────────────────────────────────────────────────────

-- 1. MEMBER DETAILS RPC
CREATE OR REPLACE FUNCTION public.admin_user_details(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_role_profile JSONB;
  v_stats JSONB;
  v_result JSONB;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_user_details: admin role required'
      USING ERRCODE = '42501';
  END IF;

  SELECT role INTO v_role FROM profiles WHERE id = p_user_id;
  IF v_role IS NULL THEN
    RETURN NULL;
  END IF;

  IF v_role = 'farmer' THEN
    SELECT to_jsonb(fp) INTO v_role_profile FROM farmer_profiles fp WHERE fp.id = p_user_id;
    v_stats := jsonb_build_object(
      'harvests_total',       (SELECT COUNT(*) FROM harvests WHERE farmer_id = p_user_id),
      'harvests_active',      (SELECT COUNT(*) FROM harvests WHERE farmer_id = p_user_id AND status = 'active'),
      'harvests_listed',      (SELECT COUNT(*) FROM harvests WHERE farmer_id = p_user_id AND is_listed = TRUE),
      'records_total',        (SELECT COUNT(*) FROM cultivation_records WHERE farmer_id = p_user_id),
      'orders_received',      (SELECT COUNT(*) FROM orders WHERE farmer_id = p_user_id),
      'orders_delivered',     (SELECT COUNT(*) FROM orders WHERE farmer_id = p_user_id AND status = 'delivered'),
      'sales_value',          (SELECT COALESCE(SUM(total_price), 0) FROM orders WHERE farmer_id = p_user_id AND status = 'delivered'),
      'input_orders',         (SELECT COUNT(*) FROM supplier_orders WHERE farmer_id = p_user_id),
      'buyback_agreements',   (SELECT COUNT(*) FROM buyback_agreements WHERE farmer_id = p_user_id)
    );
  ELSIF v_role = 'buyer' THEN
    SELECT to_jsonb(bp) INTO v_role_profile FROM buyer_profiles bp WHERE bp.id = p_user_id;
    v_stats := jsonb_build_object(
      'orders_total',         (SELECT COUNT(*) FROM orders WHERE buyer_id = p_user_id),
      'orders_open',          (SELECT COUNT(*) FROM orders WHERE buyer_id = p_user_id
                                 AND status NOT IN ('delivered', 'declined', 'cancelled')),
      'orders_delivered',     (SELECT COUNT(*) FROM orders WHERE buyer_id = p_user_id AND status = 'delivered'),
      'orders_cancelled',     (SELECT COUNT(*) FROM orders WHERE buyer_id = p_user_id AND status IN ('declined', 'cancelled')),
      'spend_value',          (SELECT COALESCE(SUM(total_price), 0) FROM orders WHERE buyer_id = p_user_id AND status = 'delivered'),
      'farmers_bought_from',  (SELECT COUNT(DISTINCT farmer_id) FROM orders WHERE buyer_id = p_user_id)
    );
  ELSIF v_role = 'supplier' THEN
    SELECT to_jsonb(sp) INTO v_role_profile FROM supplier_profiles sp WHERE sp.id = p_user_id;
    v_stats := jsonb_build_object(
      'catalogue_items',      (SELECT COUNT(*) FROM catalogue_items WHERE supplier_id = p_user_id),
      'input_orders',         (SELECT COUNT(*) FROM supplier_orders WHERE supplier_id = p_user_id),
      'input_orders_open',    (SELECT COUNT(*) FROM supplier_orders WHERE supplier_id = p_user_id
                                 AND status IN ('pending', 'confirmed', 'shipped')),
      'sales_value',          (SELECT COALESCE(SUM(total_amount), 0) FROM supplier_orders WHERE supplier_id = p_user_id AND status = 'delivered'),
      'buyback_programs',     (SELECT COUNT(*) FROM buyback_programs WHERE supplier_id = p_user_id),
      'buyback_agreements',   (SELECT COUNT(*) FROM buyback_agreements WHERE supplier_id = p_user_id),
      'enrolled_farmers',     (SELECT COALESCE(SUM(enrolled_farmers), 0) FROM buyback_programs WHERE supplier_id = p_user_id AND status = 'active')
    );
  ELSE
    v_stats := '{}'::jsonb;
  END IF;

  SELECT jsonb_build_object(
    'profile', to_jsonb(p),
    'role_profile', v_role_profile,
    'auth', (
      SELECT jsonb_build_object(
        'email',              u.email,
        'phone',              u.phone,
        'email_confirmed_at', u.email_confirmed_at,
        'phone_confirmed_at', u.phone_confirmed_at,
        'last_sign_in_at',    u.last_sign_in_at,
        'created_at',         u.created_at,
        'providers',          COALESCE(u.raw_app_meta_data -> 'providers', to_jsonb(ARRAY[u.raw_app_meta_data ->> 'provider']))
      )
      FROM auth.users u WHERE u.id = p_user_id
    ),
    'verification', (
      SELECT jsonb_build_object(
        'status',         vr.status,
        'document_type',  vr.document_type,
        'document_number', vr.document_number,
        'document_count', COALESCE(array_length(vr.document_urls, 1), 0),
        'submitted_at',   vr.submitted_at,
        'reviewed_at',    vr.reviewed_at,
        'reviewer_notes', vr.reviewer_notes,
        'reviewer_name',  rv.full_name
      )
      FROM verification_requests vr
      LEFT JOIN profiles rv ON rv.id = vr.reviewed_by
      WHERE vr.user_id = p_user_id
      ORDER BY vr.submitted_at DESC NULLS LAST
      LIMIT 1
    ),
    'stats', v_stats
  ) INTO v_result
  FROM profiles p
  WHERE p.id = p_user_id;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_user_details(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_user_details(UUID) TO authenticated;

-- 2. ADMIN READ ACCESS + REALTIME FOR ROLE PROFILE TABLES
-- buyer_profiles already has an admin FOR ALL policy (migration 013).
DROP POLICY IF EXISTS "Admin views all farmer profiles" ON public.farmer_profiles;
CREATE POLICY "Admin views all farmer profiles"
  ON public.farmer_profiles FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admin views all supplier profiles" ON public.supplier_profiles;
CREATE POLICY "Admin views all supplier profiles"
  ON public.supplier_profiles FOR SELECT
  USING (public.is_admin());

DO $$
DECLARE
  t TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY ARRAY['farmer_profiles', 'buyer_profiles', 'supplier_profiles']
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
