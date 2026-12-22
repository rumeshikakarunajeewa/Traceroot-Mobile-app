-- Keep the order for administration while expiring both user histories.
CREATE EXTENSION IF NOT EXISTS pg_cron;

ALTER TABLE public.supplier_orders ADD COLUMN IF NOT EXISTS delivered_at timestamptz;

-- Legacy deliveries have no reliable timestamp. Give them a full retention window.
UPDATE public.supplier_orders SET delivered_at = now()
WHERE status = 'delivered' AND delivered_at IS NULL;

CREATE OR REPLACE FUNCTION public.stamp_supplier_delivery()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.status <> 'delivered' THEN
    NEW.delivered_at := NULL;
  ELSIF TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'delivered' THEN
    NEW.delivered_at := now();
  ELSE
    NEW.delivered_at := OLD.delivered_at;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS stamp_supplier_delivery ON public.supplier_orders;
CREATE TRIGGER stamp_supplier_delivery
BEFORE INSERT OR UPDATE OF status, delivered_at ON public.supplier_orders
FOR EACH ROW EXECUTE FUNCTION public.stamp_supplier_delivery();

CREATE INDEX IF NOT EXISTS supplier_order_history_expiry
ON public.supplier_orders(delivered_at)
WHERE status = 'delivered' AND (farmer_deleted_at IS NULL OR supplier_deleted_at IS NULL);

CREATE OR REPLACE FUNCTION public.expire_supplier_order_history()
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = pg_catalog AS $$
  UPDATE public.supplier_orders
  SET farmer_deleted_at = coalesce(farmer_deleted_at, now()),
      supplier_deleted_at = coalesce(supplier_deleted_at, now())
  WHERE status = 'delivered'
    AND delivered_at <= now() - interval '336 hours'
    AND (farmer_deleted_at IS NULL OR supplier_deleted_at IS NULL);
$$;
REVOKE ALL ON FUNCTION public.expire_supplier_order_history() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('expire-supplier-order-history', '* * * * *',
  'SELECT public.expire_supplier_order_history()');
