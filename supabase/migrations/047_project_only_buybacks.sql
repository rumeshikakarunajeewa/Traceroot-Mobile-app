-- Retire agreement access without deleting historical records or links.
REVOKE ALL ON public.buyback_agreements FROM PUBLIC, anon, authenticated;
ALTER TABLE public.user_ratings ADD CONSTRAINT ratings_no_new_buyback_agreements
  CHECK (context_type IS DISTINCT FROM 'buyback_agreement') NOT VALID;
DROP FUNCTION IF EXISTS public.mark_buyback_project_application_agreement(uuid, uuid);
DROP TRIGGER IF EXISTS trg_refresh_buyback_project_counts ON public.buyback_agreements;
DROP TRIGGER IF EXISTS trg_buyback_project_agreement ON public.buyback_agreements;
DROP FUNCTION IF EXISTS public.refresh_buyback_project_counts();
DROP FUNCTION IF EXISTS public.enforce_buyback_project_agreement();

-- Keep existing applications and their original metadata for audit purposes.
-- New applications reserve a slot immediately. Migration 044 already locks
-- the project row and checks capacity before each insert.
CREATE OR REPLACE FUNCTION public.sync_project_applicants()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.buyback_programs p
  SET (reserved_farmers, enrolled_farmers) = (
    SELECT count(*), count(*) FROM public.buyback_project_applications a WHERE a.program_id = p.id
  )
  WHERE p.id = CASE WHEN TG_OP = 'INSERT' THEN NEW.program_id ELSE OLD.program_id END;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_project_applicants() FROM PUBLIC;
CREATE TRIGGER sync_project_applicants
AFTER INSERT OR DELETE ON public.buyback_project_applications
FOR EACH ROW EXECUTE FUNCTION public.sync_project_applicants();

UPDATE public.buyback_programs p
SET (reserved_farmers, enrolled_farmers) = (
  SELECT count(*), count(*) FROM public.buyback_project_applications a WHERE a.program_id = p.id
);

DROP POLICY IF EXISTS "Parties and admins view cancellation requests" ON public.cancellation_requests;
CREATE POLICY "View project cancellations" ON public.cancellation_requests FOR SELECT
TO authenticated USING (target_type = 'program' AND (
  public.is_admin() OR requested_by = auth.uid() OR EXISTS (
    SELECT 1 FROM public.buyback_project_applications a
    WHERE a.program_id = cancellation_requests.program_id AND a.farmer_id = auth.uid()
  )
));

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
        SELECT 1 FROM public.buyback_project_applications a
        WHERE a.program_id = p.id
      )
  );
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
  v_row public.cancellation_requests%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in to request a cancellation.' USING ERRCODE = '42501';
  END IF;
  IF char_length(v_reason) < 10 THEN
    RAISE EXCEPTION 'Please give a reason of at least 10 characters.' USING ERRCODE = '22023';
  END IF;

  IF p_target_type = 'program' THEN
    SELECT * INTO v_program FROM public.buyback_programs WHERE id = p_target_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Program not found.' USING ERRCODE = 'P0002';
    END IF;
    IF v_uid <> v_program.supplier_id THEN
      RAISE EXCEPTION 'Only the supplier who published this program can request its cancellation.'
        USING ERRCODE = '42501';
    END IF;
    IF NOT public.buyback_program_has_started(v_program.id) THEN
      RAISE EXCEPTION 'This project has no applications. You can move it to draft or delete it directly.'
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
  WHERE target_type = 'program' AND id = p_request_id AND requested_by = auth.uid() AND status = 'pending'
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only your own pending request can be withdrawn.' USING ERRCODE = '42501';
  END IF;
  RETURN to_jsonb(v_row);
END;
$$;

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

  SELECT * INTO v_req FROM public.cancellation_requests WHERE id = p_request_id AND target_type = 'program' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cancellation request not found.' USING ERRCODE = 'P0002';
  END IF;
  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'This request has already been %.', v_req.status USING ERRCODE = '22023';
  END IF;

  IF p_decision = 'approve' THEN
      UPDATE public.buyback_programs
      SET status = 'closed', updated_at = NOW()
      WHERE id = v_req.program_id;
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
    'buyback_programs', v_req.program_id::TEXT,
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
    RAISE EXCEPTION 'admin_cancellation_requests: admin role required' USING ERRCODE = '42501';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(x ORDER BY (x->>'status') = 'pending' DESC, x->>'created_at' DESC)
    FROM (
      SELECT jsonb_build_object(
        'id', cr.id,
        'request_code', cr.request_code,
        'target_type', cr.target_type,
        'program_id', cr.program_id,
        'status', cr.status,
        'reason', cr.reason,
        'admin_notes', cr.admin_notes,
        'created_at', cr.created_at,
        'reviewed_at', cr.reviewed_at,
        'requester_role', cr.requester_role,
        'requester_name', COALESCE(rq.full_name, rq.farm_name),
        'reviewer_name', rv.full_name,
        'target_code', p.program_code, 'target_status', p.status, 'crop_name', p.crop_name,
        'supplier_name', COALESCE(sp.full_name, sp.farm_name),
        'unit', p.unit, 'price', p.buyback_price
      ) AS x
      FROM public.cancellation_requests cr
      LEFT JOIN public.profiles rq ON rq.id = cr.requested_by
      LEFT JOIN public.profiles rv ON rv.id = cr.reviewed_by
      LEFT JOIN public.buyback_programs p ON p.id = cr.program_id
      LEFT JOIN public.profiles sp ON sp.id = p.supplier_id
      WHERE cr.target_type = 'program' AND (p_status IS NULL OR cr.status = p_status)
    ) t
  ), '[]'::jsonb);
END;
$$;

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
      'project_applications', (SELECT COUNT(*) FROM buyback_project_applications),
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
              ba.program_code AS detail,
              NULL::numeric AS amount,
              ba.created_at AS at,
              COALESCE(p.full_name, p.farm_name) AS actor
            FROM buyback_programs ba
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
             'Project application for ' || p.crop_name,
             p.program_code, p.status, NULL::numeric, COALESCE(ba.updated_at, ba.created_at)
      FROM buyback_project_applications ba JOIN buyback_programs p ON p.id = ba.program_id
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
      'buyback_project_applications',   (SELECT COUNT(*) FROM buyback_project_applications WHERE farmer_id = p_user_id)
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
      'buyback_project_applications',   (SELECT COUNT(*) FROM buyback_project_applications WHERE supplier_id = p_user_id),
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

CREATE OR REPLACE FUNCTION public.admin_members(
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
        (SELECT MAX(COALESCE(updated_at, created_at)) FROM buyback_project_applications WHERE supplier_id = m.id OR farmer_id = m.id),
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
