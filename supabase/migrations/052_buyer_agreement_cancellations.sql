-- Marketplace contracts are separate from the legacy buyback agreements.
CREATE TABLE public.agreement_cancellations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id uuid NOT NULL REFERENCES public.contracts(id),
  requested_by uuid NOT NULL REFERENCES public.profiles(id),
  reason text NOT NULL CHECK (reason ~ '[^[:space:]]' AND length(reason) <= 300),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES public.profiles(id),
  reviewed_at timestamptz,
  admin_notes text
);
CREATE UNIQUE INDEX agreement_one_pending_cancellation
  ON public.agreement_cancellations(contract_id) WHERE status = 'pending';
CREATE INDEX agreement_cancellation_history ON public.agreement_cancellations(contract_id, created_at DESC);
ALTER TABLE public.agreement_cancellations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.agreement_cancellations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.agreement_cancellations TO authenticated;
CREATE POLICY "Buyer and admin read cancellation history" ON public.agreement_cancellations
  FOR SELECT TO authenticated USING (requested_by = auth.uid() OR public.is_admin());
ALTER PUBLICATION supabase_realtime ADD TABLE public.agreement_cancellations;

CREATE FUNCTION public.request_agreement_cancellation(p_contract_id uuid, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_reason IS NULL OR p_reason !~ '[^[:space:]]' OR length(p_reason) > 300 THEN
    RAISE EXCEPTION 'Give a reason of up to 300 characters.';
  END IF;
  PERFORM 1 FROM public.contracts WHERE id = p_contract_id AND buyer_id = auth.uid()
    AND listing_id IS NOT NULL AND status IN ('pending','accepted') FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only the buyer can request cancellation of a pending or accepted agreement.';
  END IF;
  INSERT INTO public.agreement_cancellations(contract_id, requested_by, reason)
  VALUES (p_contract_id, auth.uid(), btrim(p_reason));
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Cancellation is already waiting for admin approval.';
END;
$$;

-- Runs before the existing transition trigger, which handles stock and timestamps.
CREATE FUNCTION public.guard_agreement_cancellation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.listing_id IS NULL OR NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  IF NEW.status = 'cancelled' AND auth.uid() IS DISTINCT FROM OLD.farmer_id THEN
    IF public.is_admin() IS NOT TRUE OR NOT EXISTS (
      SELECT 1 FROM public.agreement_cancellations
      WHERE contract_id = OLD.id AND status = 'approved' AND reviewed_by = auth.uid()
    ) THEN
      RAISE EXCEPTION 'Buyer cancellation requires admin approval.' USING ERRCODE = '42501';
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
CREATE TRIGGER trg_agreement_cancellation_guard BEFORE UPDATE OF status ON public.contracts
  FOR EACH ROW EXECUTE FUNCTION public.guard_agreement_cancellation();

CREATE FUNCTION public.admin_review_agreement_cancellation(p_request_id uuid, p_decision text, p_notes text DEFAULT NULL)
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
  WHERE id = p_request_id AND status = 'pending' AND requested_by = c.buyer_id RETURNING * INTO r;
  IF NOT FOUND THEN RAISE EXCEPTION 'This request is no longer pending.'; END IF;
  IF p_decision = 'approve' THEN
    UPDATE public.contracts SET status = 'cancelled' WHERE id = c.id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Could not cancel the agreement.'; END IF;
  END IF;
  INSERT INTO public.admin_audit_logs(admin_id, action, target_entity, target_id, details)
  VALUES (auth.uid(), 'CANCELLATION_' || upper(r.status), 'contracts', c.id::text,
    jsonb_build_object('request_id',r.id,'reason',r.reason,'admin_notes',notes));
  INSERT INTO public.notifications(user_id,title,body,type,ref_id,ref_key)
  VALUES (c.buyer_id,'Cancellation ' || r.status,
    format('Your cancellation request for %s was %s. %s', c.crop_required,r.status,coalesce(notes,'')),
    'contract',c.id,c.id::text);
END;
$$;
REVOKE ALL ON FUNCTION public.request_agreement_cancellation(uuid,text),
  public.admin_review_agreement_cancellation(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_agreement_cancellation(uuid,text),
  public.admin_review_agreement_cancellation(uuid,text,text) TO authenticated;
