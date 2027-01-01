-- BEFORE UPDATE runs before Postgres computes the generated total_price.
CREATE OR REPLACE FUNCTION public.guard_order_changes() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF current_user NOT IN ('authenticated','anon') THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.reserved_listing_id IS NOT NULL OR NEW.cancellation_state IS NOT NULL
      OR NEW.cancellation_reason IS NOT NULL OR lower(NEW.status) NOT IN ('new','pending') THEN
      RAISE EXCEPTION 'Invalid initial order state.';
    END IF;
  ELSIF auth.uid() IS DISTINCT FROM OLD.farmer_id OR auth.uid() IS NULL
    OR OLD.cancellation_state = 'pending'
    OR (to_jsonb(NEW) - ARRAY['status','status_timestamps','decline_reason','updated_at','total_price'])
      IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status','status_timestamps','decline_reason','updated_at','total_price'])
    OR NOT ((OLD.status = 'new' AND NEW.status IN ('accepted','declined'))
      OR (OLD.status = 'accepted' AND NEW.status = 'ready')
      OR (OLD.status = 'ready' AND NEW.status = 'delivered')) THEN
    RAISE EXCEPTION 'Order changed or cancellation awaiting review. Refresh the order.';
  END IF;
  RETURN NEW;
END;
$$;
