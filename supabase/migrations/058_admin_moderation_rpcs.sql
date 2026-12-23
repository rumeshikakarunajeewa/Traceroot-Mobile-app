-- ─────────────────────────────────────────────────────────────────
-- TraceRoot Migration: 058_admin_moderation_rpcs.sql
-- Description: Admin moderation actions used by the admin web system.
--
--   Every function:
--     • requires public.is_admin() (the caller's auth.uid() is an admin
--       profile — web admins act through their actor profile),
--     • validates the state change and requires a reason where an action
--       affects another user,
--     • writes public.admin_audit_logs (web attribution is added by the
--       trigger from migration 056),
--     • notifies the affected user(s).
--
--   Existing triggers keep running: listing validation, buyer order
--   notifications, buy-back cancellation guards (which already let admins
--   through), and trg_verification_approval.
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.admin_require(p_fn TEXT)
RETURNS UUID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_admin() IS NOT TRUE THEN
    RAISE EXCEPTION '%: admin role required', p_fn USING ERRCODE = '42501';
  END IF;
  RETURN auth.uid();
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reason(p_reason TEXT, p_required BOOLEAN)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v TEXT := NULLIF(btrim(COALESCE(p_reason, '')), '');
BEGIN
  IF p_required AND v IS NULL THEN
    RAISE EXCEPTION 'Give a reason for this action.' USING ERRCODE = '22023';
  END IF;
  IF v IS NOT NULL AND char_length(v) > 500 THEN
    RAISE EXCEPTION 'Reason must be 500 characters or fewer.' USING ERRCODE = '22023';
  END IF;
  RETURN v;
END;
$$;

-- 1. Marketplace listing: pause / reactivate ────────────────────────
CREATE OR REPLACE FUNCTION public.admin_set_listing_active(
  p_listing_id UUID,
  p_active BOOLEAN,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID := public.admin_require('admin_set_listing_active');
  v_reason TEXT := public.admin_reason(p_reason, NOT p_active);
  v_row public.harvest_listings%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.harvest_listings WHERE id = p_listing_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Listing not found.' USING ERRCODE = 'P0002';
  END IF;
  IF p_active AND COALESCE(v_row.available_qty, 0) <= 0 THEN
    RAISE EXCEPTION 'A sold-out listing cannot be reactivated.' USING ERRCODE = '22023';
  END IF;
  IF COALESCE(v_row.is_active, FALSE) = p_active THEN
    RETURN to_jsonb(v_row);
  END IF;

  UPDATE public.harvest_listings SET is_active = p_active
  WHERE id = p_listing_id
  RETURNING * INTO v_row;

  INSERT INTO public.admin_audit_logs (admin_id, action, target_entity, target_id, details)
  VALUES (v_admin, CASE WHEN p_active THEN 'LISTING_REACTIVATED' ELSE 'LISTING_PAUSED' END,
          'harvest_listings', v_row.id::TEXT,
          jsonb_build_object('title', v_row.title, 'farmer_id', v_row.farmer_id, 'reason', v_reason));

  INSERT INTO public.notifications (user_id, title, body, type, ref_id, ref_key)
  VALUES (v_row.farmer_id,
          CASE WHEN p_active THEN 'Listing reactivated' ELSE 'Listing paused by admin' END,
          CASE WHEN p_active
            THEN format('Your listing "%s" is live again.', v_row.title)
            ELSE format('Your listing "%s" was paused by an admin. Reason: %s', v_row.title, v_reason)
          END,
          'order', v_row.id, 'listing:' || v_row.id::TEXT);

  RETURN to_jsonb(v_row);
END;
$$;

-- 2. Buyer order: force cancel ─────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_cancel_order(
  p_order_id TEXT,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID := public.admin_require('admin_cancel_order');
  v_reason TEXT := public.admin_reason(p_reason, TRUE);
  v_row public.orders%ROWTYPE;
  v_restocked BOOLEAN := FALSE;
BEGIN
  SELECT * INTO v_row FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.' USING ERRCODE = 'P0002';
  END IF;
  IF v_row.status IN ('delivered', 'declined', 'cancelled') THEN
    RAISE EXCEPTION 'This order is already %.', v_row.status USING ERRCODE = '22023';
  END IF;

  -- Give reserved stock back to the crop's sale listing when the produce has
  -- not left the farm yet.
  IF v_row.crop_id IS NOT NULL AND v_row.status NOT IN ('in_transit') THEN
    UPDATE public.harvest_listings
    SET available_qty = available_qty + v_row.quantity
    WHERE id = (
      SELECT id FROM public.harvest_listings
      WHERE harvest_id = v_row.crop_id AND NOT agreement_only
      ORDER BY is_active DESC, created_at DESC
      LIMIT 1
    );
    v_restocked := FOUND;
  END IF;

  UPDATE public.orders
  SET status = 'cancelled',
      decline_reason = 'Cancelled by admin: ' || v_reason,
      status_timestamps = COALESCE(status_timestamps, '{}'::jsonb) || jsonb_build_object('cancelled', NOW()),
      updated_at = NOW()
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  INSERT INTO public.admin_audit_logs (admin_id, action, target_entity, target_id, details)
  VALUES (v_admin, 'ORDER_CANCELLED', 'orders', v_row.id,
          jsonb_build_object('buyer_id', v_row.buyer_id, 'farmer_id', v_row.farmer_id,
                             'total_price', v_row.total_price, 'restocked', v_restocked,
                             'reason', v_reason));

  -- The buyer is notified by trg_notify_buyer_order_change.
  IF v_row.farmer_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, body, type, ref_key)
    VALUES (v_row.farmer_id, 'Order cancelled by admin',
            format('Order %s was cancelled by an admin. Reason: %s', v_row.id, v_reason),
            'order', 'order:' || v_row.id);
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

-- 3. Supplier (input) order: cancel ────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_cancel_supplier_order(
  p_order_id UUID,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID := public.admin_require('admin_cancel_supplier_order');
  v_reason TEXT := public.admin_reason(p_reason, TRUE);
  v_row public.supplier_orders%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.supplier_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Supplier order not found.' USING ERRCODE = 'P0002';
  END IF;
  IF v_row.status IN ('delivered', 'cancelled') THEN
    RAISE EXCEPTION 'This order is already %.', v_row.status USING ERRCODE = '22023';
  END IF;

  UPDATE public.supplier_orders
  SET status = 'cancelled',
      notes = concat_ws(E'\n', NULLIF(notes, ''), 'Cancelled by admin: ' || v_reason)
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  INSERT INTO public.admin_audit_logs (admin_id, action, target_entity, target_id, details)
  VALUES (v_admin, 'SUPPLIER_ORDER_CANCELLED', 'supplier_orders', v_row.id::TEXT,
          jsonb_build_object('farmer_id', v_row.farmer_id, 'supplier_id', v_row.supplier_id,
                             'total_amount', v_row.total_amount, 'reason', v_reason));

  INSERT INTO public.notifications (user_id, title, body, type, ref_id, ref_key)
  SELECT u, 'Input order cancelled by admin',
         format('An input order was cancelled by an admin. Reason: %s', v_reason),
         'order', v_row.id, 'supplier_order:' || v_row.id::TEXT
  FROM unnest(ARRAY[v_row.farmer_id, v_row.supplier_id]) AS u;

  RETURN to_jsonb(v_row);
END;
$$;

-- 4. Supplier catalogue item: hide / show ──────────────────────────
CREATE OR REPLACE FUNCTION public.admin_set_catalogue_available(
  p_item_id UUID,
  p_available BOOLEAN,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID := public.admin_require('admin_set_catalogue_available');
  v_reason TEXT := public.admin_reason(p_reason, NOT p_available);
  v_row public.catalogue_items%ROWTYPE;
BEGIN
  UPDATE public.catalogue_items SET is_available = p_available
  WHERE id = p_item_id
  RETURNING * INTO v_row;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Catalogue item not found.' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.admin_audit_logs (admin_id, action, target_entity, target_id, details)
  VALUES (v_admin, CASE WHEN p_available THEN 'CATALOGUE_ITEM_SHOWN' ELSE 'CATALOGUE_ITEM_HIDDEN' END,
          'catalogue_items', v_row.id::TEXT,
          jsonb_build_object('name', v_row.name, 'supplier_id', v_row.supplier_id, 'reason', v_reason));

  INSERT INTO public.notifications (user_id, title, body, type, ref_id, ref_key)
  VALUES (v_row.supplier_id,
          CASE WHEN p_available THEN 'Catalogue item visible again' ELSE 'Catalogue item hidden by admin' END,
          CASE WHEN p_available
            THEN format('"%s" is visible to farmers again.', v_row.name)
            ELSE format('"%s" was hidden by an admin. Reason: %s', v_row.name, v_reason)
          END,
          'order', v_row.id, 'catalogue:' || v_row.id::TEXT);

  RETURN to_jsonb(v_row);
END;
$$;

-- 5. Buy-back program: close (cancels open agreements) ─────────────
CREATE OR REPLACE FUNCTION public.admin_close_buyback_program(
  p_program_id UUID,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID := public.admin_require('admin_close_buyback_program');
  v_reason TEXT := public.admin_reason(p_reason, TRUE);
  v_row public.buyback_programs%ROWTYPE;
  v_farmers UUID[];
BEGIN
  SELECT * INTO v_row FROM public.buyback_programs WHERE id = p_program_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Buy-back program not found.' USING ERRCODE = 'P0002';
  END IF;
  IF v_row.status = 'closed' THEN
    RAISE EXCEPTION 'This program is already closed.' USING ERRCODE = '22023';
  END IF;

  WITH cancelled AS (
    UPDATE public.buyback_agreements
    SET status = 'cancelled', updated_at = NOW()
    WHERE program_id = v_row.id AND status IN ('pending', 'active')
    RETURNING farmer_id
  )
  SELECT array_agg(DISTINCT farmer_id) INTO v_farmers FROM cancelled;

  UPDATE public.cancellation_requests
  SET status = 'withdrawn', reviewed_by = v_admin, reviewed_at = NOW(),
      admin_notes = 'Program closed by admin: ' || v_reason
  WHERE status = 'pending'
    AND (program_id = v_row.id
         OR agreement_id IN (SELECT id FROM public.buyback_agreements WHERE program_id = v_row.id));

  UPDATE public.buyback_programs
  SET status = 'closed', updated_at = NOW()
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  INSERT INTO public.admin_audit_logs (admin_id, action, target_entity, target_id, details)
  VALUES (v_admin, 'BUYBACK_PROGRAM_CLOSED', 'buyback_programs', v_row.id::TEXT,
          jsonb_build_object('program_code', v_row.program_code, 'supplier_id', v_row.supplier_id,
                             'cancelled_agreements_for', COALESCE(to_jsonb(v_farmers), '[]'::jsonb),
                             'reason', v_reason));

  INSERT INTO public.notifications (user_id, title, body, type, ref_id, ref_key)
  SELECT u, 'Buy-back project closed by admin',
         format('Buy-back project %s (%s) was closed by an admin. Reason: %s',
                v_row.program_code, v_row.crop_name, v_reason),
         'contract', v_row.id, 'buyback_program:' || v_row.id::TEXT
  FROM unnest(array_append(COALESCE(v_farmers, ARRAY[]::UUID[]), v_row.supplier_id)) AS u;

  RETURN to_jsonb(v_row);
END;
$$;

-- 6. Disputes: investigate / resolve / dismiss ─────────────────────
CREATE OR REPLACE FUNCTION public.admin_update_dispute(
  p_dispute_id UUID,
  p_status TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID := public.admin_require('admin_update_dispute');
  v_notes TEXT := public.admin_reason(p_notes, p_status IN ('resolved', 'dismissed'));
  v_row public.disputes%ROWTYPE;
BEGIN
  IF p_status NOT IN ('under_investigation', 'resolved', 'dismissed') THEN
    RAISE EXCEPTION 'Status must be under_investigation, resolved or dismissed.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row FROM public.disputes WHERE id = p_dispute_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dispute not found.' USING ERRCODE = 'P0002';
  END IF;
  IF v_row.status IN ('resolved', 'dismissed') THEN
    RAISE EXCEPTION 'This dispute is already %.', v_row.status USING ERRCODE = '22023';
  END IF;

  UPDATE public.disputes
  SET status = p_status,
      resolution_notes = COALESCE(v_notes, resolution_notes),
      resolved_by = CASE WHEN p_status IN ('resolved', 'dismissed') THEN v_admin ELSE resolved_by END,
      resolved_at = CASE WHEN p_status IN ('resolved', 'dismissed') THEN NOW() ELSE resolved_at END
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  INSERT INTO public.admin_audit_logs (admin_id, action, target_entity, target_id, details)
  VALUES (v_admin, 'DISPUTE_' || upper(p_status), 'disputes', v_row.id::TEXT,
          jsonb_build_object('dispute_code', v_row.dispute_code, 'notes', v_notes));

  INSERT INTO public.notifications (user_id, title, body, type, ref_id, ref_key)
  SELECT u,
         format('Dispute %s %s', v_row.dispute_code, replace(p_status, '_', ' ')),
         COALESCE(v_notes, 'An admin is now investigating this dispute.'),
         CASE WHEN v_row.order_id IS NOT NULL THEN 'order' ELSE 'contract' END,
         v_row.id, 'dispute:' || v_row.id::TEXT
  FROM unnest(ARRAY[v_row.reporter_id, v_row.respondent_id]) AS u;

  RETURN to_jsonb(v_row);
END;
$$;

-- 7. Verification requests: approve / reject / ask for more info ────
CREATE OR REPLACE FUNCTION public.admin_review_verification(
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
  v_admin UUID := public.admin_require('admin_review_verification');
  v_notes TEXT := public.admin_reason(p_notes, p_decision IN ('rejected', 'more_info_needed'));
  v_row public.verification_requests%ROWTYPE;
BEGIN
  IF p_decision NOT IN ('approved', 'rejected', 'more_info_needed') THEN
    RAISE EXCEPTION 'Decision must be approved, rejected or more_info_needed.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row FROM public.verification_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Verification request not found.' USING ERRCODE = 'P0002';
  END IF;
  IF v_row.status NOT IN ('pending', 'more_info_needed') THEN
    RAISE EXCEPTION 'This request has already been %.', v_row.status USING ERRCODE = '22023';
  END IF;

  -- trg_verification_approval sets profiles.is_verified and logs approvals;
  -- trg_notify_buyer_verification_change notifies buyers.
  UPDATE public.verification_requests
  SET status = p_decision,
      reviewed_by = v_admin,
      reviewer_notes = v_notes,
      reviewed_at = NOW()
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  IF p_decision <> 'approved' THEN
    INSERT INTO public.admin_audit_logs (admin_id, action, target_entity, target_id, details)
    VALUES (v_admin, 'VERIFICATION_' || upper(p_decision), 'verification_requests', v_row.id::TEXT,
            jsonb_build_object('user_id', v_row.user_id, 'document_type', v_row.document_type,
                               'notes', v_notes));
  END IF;

  IF v_row.role <> 'buyer' THEN
    INSERT INTO public.notifications (user_id, title, body, type, ref_id, ref_key)
    VALUES (v_row.user_id,
            CASE p_decision
              WHEN 'approved' THEN 'Account verified'
              WHEN 'rejected' THEN 'Verification rejected'
              ELSE 'More information needed'
            END,
            CASE p_decision
              WHEN 'approved' THEN 'Your documents were approved. Your account is now verified.'
              ELSE format('An admin reviewed your documents: %s', v_notes)
            END,
            'verification', v_row.id, 'verification:' || v_row.id::TEXT);
  END IF;

  RETURN to_jsonb(v_row);
END;
$$;

-- 8. Manual verification badge ─────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_set_user_verified(
  p_user_id UUID,
  p_verified BOOLEAN,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID := public.admin_require('admin_set_user_verified');
  v_reason TEXT := public.admin_reason(p_reason, NOT p_verified);
  v_row public.profiles%ROWTYPE;
BEGIN
  UPDATE public.profiles SET is_verified = p_verified, updated_at = NOW()
  WHERE id = p_user_id AND role <> 'admin'
  RETURNING * INTO v_row;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found.' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.admin_audit_logs (admin_id, action, target_entity, target_id, details)
  VALUES (v_admin, CASE WHEN p_verified THEN 'VERIFY_USER' ELSE 'REVOKE_VERIFICATION' END,
          'profiles', v_row.id::TEXT, jsonb_build_object('reason', v_reason));

  INSERT INTO public.notifications (user_id, title, body, type, ref_id, ref_key)
  VALUES (v_row.id,
          CASE WHEN p_verified THEN 'Account verified' ELSE 'Verification removed' END,
          CASE WHEN p_verified THEN 'An admin verified your account.'
               ELSE format('An admin removed your verified badge. Reason: %s', v_reason) END,
          'verification', v_row.id, 'profile_verified:' || v_row.id::TEXT);

  RETURN jsonb_build_object('id', v_row.id, 'is_verified', v_row.is_verified);
END;
$$;

-- 9. Trust score ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_set_trust_score(
  p_user_id UUID,
  p_score INTEGER,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID := public.admin_require('admin_set_trust_score');
  v_reason TEXT := public.admin_reason(p_reason, TRUE);
  v_old INTEGER;
BEGIN
  IF p_score IS NULL OR p_score < 0 OR p_score > 100 THEN
    RAISE EXCEPTION 'Trust score must be between 0 and 100.' USING ERRCODE = '22023';
  END IF;

  SELECT trust_score INTO v_old FROM public.profiles WHERE id = p_user_id AND role <> 'admin' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found.' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.profiles SET trust_score = p_score, updated_at = NOW() WHERE id = p_user_id;

  INSERT INTO public.admin_audit_logs (admin_id, action, target_entity, target_id, details)
  VALUES (v_admin, 'UPDATE_TRUST_SCORE', 'profiles', p_user_id::TEXT,
          jsonb_build_object('old_score', v_old, 'new_score', p_score, 'reason', v_reason));

  RETURN jsonb_build_object('id', p_user_id, 'old_score', v_old, 'trust_score', p_score);
END;
$$;

DO $$
DECLARE
  fn TEXT;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'public.admin_set_listing_active(uuid,boolean,text)',
    'public.admin_cancel_order(text,text)',
    'public.admin_cancel_supplier_order(uuid,text)',
    'public.admin_set_catalogue_available(uuid,boolean,text)',
    'public.admin_close_buyback_program(uuid,text)',
    'public.admin_update_dispute(uuid,text,text)',
    'public.admin_review_verification(uuid,text,text)',
    'public.admin_set_user_verified(uuid,boolean,text)',
    'public.admin_set_trust_score(uuid,integer,text)',
    'public.admin_require(text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', fn);
  END LOOP;
END $$;
