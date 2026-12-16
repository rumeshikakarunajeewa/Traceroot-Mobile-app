-- Let both parties see a pending review without exposing the other party's reason.
-- Touching updated_at on submission and rejection refreshes the contract via realtime.
CREATE FUNCTION public.agreement_cancellation_pending(c public.contracts)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.agreement_cancellations r JOIN public.contracts a ON a.id = r.contract_id
    WHERE r.contract_id = c.id AND r.status = 'pending' AND auth.uid() IN (a.buyer_id, a.farmer_id)
  );
$$;
REVOKE ALL ON FUNCTION public.agreement_cancellation_pending(public.contracts) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.agreement_cancellation_pending(public.contracts) TO authenticated;

CREATE OR REPLACE FUNCTION public.request_agreement_cancellation(p_contract_id uuid, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_reason IS NULL OR p_reason !~ '[^[:space:]]' OR length(p_reason) > 300 THEN
    RAISE EXCEPTION 'Give a reason of up to 300 characters.';
  END IF;
  PERFORM 1 FROM public.contracts WHERE id = p_contract_id
    AND listing_id IS NOT NULL AND (
      (buyer_id = auth.uid() AND status IN ('pending','accepted'))
      OR (farmer_id = auth.uid() AND status = 'accepted')
    ) FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'You cannot request cancellation at this stage.';
  END IF;
  INSERT INTO public.agreement_cancellations(contract_id, requested_by, reason)
  VALUES (p_contract_id, auth.uid(), btrim(p_reason));
  UPDATE public.contracts SET updated_at = now() WHERE id = p_contract_id;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Cancellation is already waiting for admin approval.';
END;
$$;

-- Runs before the existing transition trigger, which handles stock and timestamps.
CREATE OR REPLACE FUNCTION public.guard_agreement_cancellation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.listing_id IS NULL OR NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  IF NEW.status = 'cancelled' THEN
    IF public.is_admin() IS NOT TRUE OR NOT EXISTS (
      SELECT 1 FROM public.agreement_cancellations
      WHERE contract_id = OLD.id AND status = 'approved' AND reviewed_by = auth.uid()
    ) THEN
      RAISE EXCEPTION 'Agreement cancellation requires admin approval.' USING ERRCODE = '42501';
    END IF;
  END IF;
  -- Farmer decisions and delivery can make a pending request obsolete.
  IF NEW.status NOT IN ('pending','accepted') THEN
    UPDATE public.agreement_cancellations SET status = 'withdrawn', reviewed_at = now(),
      admin_notes = 'Agreement status changed to ' || NEW.status || ' before review.'
    WHERE contract_id = OLD.id AND status = 'pending';
  END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE FUNCTION public.admin_review_agreement_cancellation(p_request_id uuid, p_decision text, p_notes text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c public.contracts%ROWTYPE;
  r public.agreement_cancellations%ROWTYPE;
  notes text := nullif(btrim(p_notes),'');
BEGIN
  IF auth.uid() IS NULL OR public.is_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Admin role required.' USING ERRCODE = '42501';
  END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('approve','reject') THEN RAISE EXCEPTION 'Invalid decision.'; END IF;
  IF p_decision = 'reject' AND (notes IS NULL OR notes !~ '[^[:space:]]') THEN
    RAISE EXCEPTION 'Give a reason for rejecting the cancellation.';
  END IF;
  -- Always lock the contract before the request, including concurrent reviews.
  SELECT * INTO c FROM public.contracts WHERE id = (
    SELECT contract_id FROM public.agreement_cancellations WHERE id = p_request_id
  ) FOR UPDATE;
  IF NOT FOUND OR c.listing_id IS NULL OR c.status NOT IN ('pending','accepted') THEN
    RAISE EXCEPTION 'This agreement can no longer be cancelled.';
  END IF;
  UPDATE public.agreement_cancellations SET
    status = CASE WHEN p_decision = 'approve' THEN 'approved' ELSE 'rejected' END,
    reviewed_by = auth.uid(), reviewed_at = now(), admin_notes = notes
  WHERE id = p_request_id AND status = 'pending' AND (
    requested_by = c.buyer_id OR (requested_by = c.farmer_id AND c.status = 'accepted')
  ) RETURNING * INTO r;
  IF NOT FOUND THEN RAISE EXCEPTION 'This request is no longer pending.'; END IF;
  IF p_decision = 'reject' THEN
    UPDATE public.contracts SET updated_at = now() WHERE id = c.id;
  ELSE
    UPDATE public.contracts SET status = 'cancelled' WHERE id = c.id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Could not cancel the agreement.'; END IF;
  END IF;
  INSERT INTO public.admin_audit_logs(admin_id, action, target_entity, target_id, details)
  VALUES (auth.uid(), 'CANCELLATION_' || upper(r.status), 'contracts', c.id::text,
    jsonb_build_object('request_id',r.id,'reason',r.reason,'admin_notes',notes));
  -- On approval the existing contracts trigger notifies the farmer.
  -- Only the requester may receive private decision notes.
  INSERT INTO public.notifications(user_id,title,body,type,ref_id,ref_key)
  VALUES (CASE WHEN p_decision = 'approve' THEN c.buyer_id ELSE r.requested_by END,
    'Cancellation ' || r.status,
    CASE WHEN p_decision = 'approve' AND r.requested_by = c.farmer_id THEN
      format('An admin approved the farmer''s request to cancel your %s agreement.', c.crop_required)
    ELSE
    format('Your cancellation request for %s was %s. %s', c.crop_required,r.status,coalesce(notes,'')) END,
    'contract',c.id,c.id::text);
END;
$$;
