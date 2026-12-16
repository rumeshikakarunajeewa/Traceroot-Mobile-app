-- ─────────────────────────────────────────────────────────────────
-- TraceRoot Migration: 036_admin_role_processes.sql
-- Description: Live per-role process data for the Admin Overview screen
--   (Farmers / Buyers / Suppliers tabs).
--   1. admin_role_processes(): pipeline counts and latest activity for each
--      role. SECURITY DEFINER so figures are platform-wide, guarded by
--      public.is_admin().
--   2. Admin SELECT policies on supplier_orders and buyback_programs, so the
--      admin's realtime channel receives their change events (Realtime
--      applies RLS). orders and buyback_agreements already allow admins
--      (migration 011).
--   3. Adds supplier_orders, buyback_programs and catalogue_items to the
--      supabase_realtime publication.
-- ─────────────────────────────────────────────────────────────────

-- 1. ROLE PROCESSES RPC
-- p_since: start of "today" in the admin's local time zone (sent by the app).
-- Status groupings mirror how each role's screens label them:
--   buyer orders   new/Pending → accepted/confirmed/processing/Growing →
--                  ready/in_transit → delivered; declined/cancelled closed.
--   supplier orders pending (New) → confirmed/shipped (Packing) →
--                  delivered (Completed); cancelled (Declined).
CREATE OR REPLACE FUNCTION public.admin_role_processes(
  p_since TIMESTAMPTZ DEFAULT date_trunc('day', NOW()),
  p_recent_limit INT DEFAULT 3
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit INT := GREATEST(COALESCE(p_recent_limit, 3), 0);
  v_result JSONB;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'admin_role_processes: admin role required'
      USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'farmers', jsonb_build_object(
      'registered',        (SELECT COUNT(*) FROM profiles WHERE role = 'farmer'),
      'verified',          (SELECT COUNT(*) FROM profiles WHERE role = 'farmer' AND is_verified = TRUE),
      'active_journeys',   (SELECT COUNT(*) FROM harvests WHERE status = 'active'),
      'harvested',         (SELECT COUNT(*) FROM harvests WHERE status = 'harvested'),
      'listed',            (SELECT COUNT(*) FROM harvests WHERE is_listed = TRUE),
      'sold',              (SELECT COUNT(*) FROM harvests WHERE status IN ('sold', 'contracted')),
      'records_today',     (SELECT COUNT(*) FROM cultivation_records WHERE recorded_at >= p_since),
      'incoming_orders',   (SELECT COUNT(*) FROM orders WHERE status IN ('new', 'Pending')),
      'buyback_offers',    (SELECT COUNT(*) FROM buyback_agreements WHERE status = 'pending'),
      'recent', COALESCE((
        SELECT jsonb_agg(x ORDER BY x.at DESC)
        FROM (
          SELECT
            h.id::TEXT AS id,
            h.crop_name AS title,
            h.status,
            h.current_stage AS detail,
            h.created_at AS at,
            COALESCE(p.full_name, p.farm_name) AS actor
          FROM harvests h
          LEFT JOIN profiles p ON p.id = h.farmer_id
          ORDER BY h.created_at DESC NULLS LAST
          LIMIT v_limit
        ) x
      ), '[]'::jsonb)
    ),

    'buyers', jsonb_build_object(
      'registered',      (SELECT COUNT(*) FROM profiles WHERE role = 'buyer'),
      'verified',        (SELECT COUNT(*) FROM profiles WHERE role = 'buyer' AND is_verified = TRUE),
      'orders_placed',   (SELECT COUNT(*) FROM orders WHERE status IN ('new', 'Pending')),
      'orders_confirmed',(SELECT COUNT(*) FROM orders WHERE status IN ('accepted', 'confirmed', 'processing', 'Growing')),
      'orders_shipping', (SELECT COUNT(*) FROM orders WHERE status IN ('ready', 'in_transit')),
      'orders_delivered',(SELECT COUNT(*) FROM orders WHERE status = 'delivered'),
      'orders_closed',   (SELECT COUNT(*) FROM orders WHERE status IN ('declined', 'cancelled')),
      'orders_today',    (SELECT COUNT(*) FROM orders WHERE created_at >= p_since),
      'delivered_value', (SELECT COALESCE(SUM(total_price), 0) FROM orders WHERE status = 'delivered'),
      'recent', COALESCE((
        SELECT jsonb_agg(x ORDER BY x.at DESC)
        FROM (
          SELECT
            o.id::TEXT AS id,
            COALESCE(h.crop_name, 'Order') AS title,
            o.status,
            o.id::TEXT AS detail,
            o.total_price AS amount,
            o.created_at AS at,
            COALESCE(p.full_name, p.farm_name) AS actor
          FROM orders o
          LEFT JOIN harvests h ON h.id = o.crop_id
          LEFT JOIN profiles p ON p.id = o.buyer_id
          ORDER BY o.created_at DESC NULLS LAST
          LIMIT v_limit
        ) x
      ), '[]'::jsonb)
    ),

    'suppliers', jsonb_build_object(
      'registered',           (SELECT COUNT(*) FROM profiles WHERE role = 'supplier'),
      'verified',             (SELECT COUNT(*) FROM profiles WHERE role = 'supplier' AND is_verified = TRUE),
      'catalogue_available',  (SELECT COUNT(*) FROM catalogue_items WHERE is_available IS NOT FALSE AND COALESCE(stock_qty, 0) > 0),
      'catalogue_out',        (SELECT COUNT(*) FROM catalogue_items WHERE is_available = FALSE OR COALESCE(stock_qty, 0) <= 0),
      'orders_new',           (SELECT COUNT(*) FROM supplier_orders WHERE status = 'pending'),
      'orders_packing',       (SELECT COUNT(*) FROM supplier_orders WHERE status IN ('confirmed', 'shipped')),
      'orders_completed',     (SELECT COUNT(*) FROM supplier_orders WHERE status = 'delivered'),
      'orders_declined',      (SELECT COUNT(*) FROM supplier_orders WHERE status = 'cancelled'),
      'programs_active',      (SELECT COUNT(*) FROM buyback_programs WHERE status = 'active'),
      'programs_draft',       (SELECT COUNT(*) FROM buyback_programs WHERE status = 'draft'),
      'programs_closed',      (SELECT COUNT(*) FROM buyback_programs WHERE status = 'closed'),
      'enrolled_farmers',     (SELECT COALESCE(SUM(enrolled_farmers), 0) FROM buyback_programs WHERE status = 'active'),
      'agreements_pending',   (SELECT COUNT(*) FROM buyback_agreements WHERE status = 'pending'),
      'agreements_active',    (SELECT COUNT(*) FROM buyback_agreements WHERE status = 'active'),
      'agreements_fulfilled', (SELECT COUNT(*) FROM buyback_agreements WHERE status = 'fulfilled'),
      'recent', COALESCE((
        SELECT jsonb_agg(x ORDER BY x.at DESC)
        FROM (
          SELECT * FROM (
            SELECT
              so.id::TEXT AS id,
              'Input order' AS title,
              so.status,
              'supplier_order' AS detail,
              so.total_amount AS amount,
              so.created_at AS at,
              COALESCE(p.full_name, p.farm_name) AS actor
            FROM supplier_orders so
            LEFT JOIN profiles p ON p.id = so.supplier_id
            ORDER BY so.created_at DESC NULLS LAST
            LIMIT v_limit
          ) a
          UNION ALL
          SELECT * FROM (
            SELECT
              ba.id::TEXT AS id,
              ba.crop_name || ' buy-back' AS title,
              ba.status,
              ba.agreement_code AS detail,
              ba.total_commitment AS amount,
              ba.created_at AS at,
              COALESCE(p.full_name, p.farm_name) AS actor
            FROM buyback_agreements ba
            LEFT JOIN profiles p ON p.id = ba.supplier_id
            ORDER BY ba.created_at DESC NULLS LAST
            LIMIT v_limit
          ) b
          ORDER BY at DESC NULLS LAST
          LIMIT v_limit
        ) x
      ), '[]'::jsonb)
    )
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_role_processes(TIMESTAMPTZ, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_role_processes(TIMESTAMPTZ, INT) TO authenticated;

CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders (status);
CREATE INDEX IF NOT EXISTS idx_supplier_orders_status ON public.supplier_orders (status);
CREATE INDEX IF NOT EXISTS idx_buyback_agreements_status ON public.buyback_agreements (status);

-- 2. ADMIN READ ACCESS (needed for realtime events to reach the admin)
DROP POLICY IF EXISTS "Admin views all supplier orders" ON public.supplier_orders;
CREATE POLICY "Admin views all supplier orders"
  ON public.supplier_orders FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admin views all buyback programs" ON public.buyback_programs;
CREATE POLICY "Admin views all buyback programs"
  ON public.buyback_programs FOR SELECT
  USING (public.is_admin());

-- 3. REALTIME PUBLICATION
DO $$
DECLARE
  t TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY ARRAY[
      'orders',
      'supplier_orders',
      'buyback_programs',
      'buyback_agreements',
      'catalogue_items'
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
