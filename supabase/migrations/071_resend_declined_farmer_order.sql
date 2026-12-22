ALTER TABLE public.supplier_orders ADD COLUMN IF NOT EXISTS resent_order_id uuid;

CREATE OR REPLACE FUNCTION public.resend_declined_farmer_order(p_order_id uuid, p_expected_total numeric)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  original public.supplier_orders%ROWTYPE;
  product public.catalogue_items%ROWTYPE;
  line jsonb;
  qty integer;
  amount numeric := 0;
  new_id uuid;
BEGIN
  SELECT * INTO original FROM public.supplier_orders
  WHERE id = p_order_id AND farmer_id = auth.uid()
    AND status = 'cancelled' AND farmer_deleted_at IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This declined order is no longer available.' USING ERRCODE = 'P0001';
  END IF;
  -- A retried request must not reserve stock twice.
  IF original.resent_order_id IS NOT NULL THEN
    RETURN original.resent_order_id;
  END IF;
  IF jsonb_typeof(original.items) <> 'array' OR original.items = '[]'::jsonb THEN
    RAISE EXCEPTION 'Please place a new order from the catalogue.';
  END IF;

  FOR line IN SELECT value FROM jsonb_array_elements(original.items) ORDER BY value->>'catalogueItemId' LOOP
    SELECT * INTO product FROM public.catalogue_items
    WHERE id = (line->>'catalogueItemId')::uuid AND supplier_id = original.supplier_id
    FOR UPDATE;
    IF NOT FOUND OR product.is_available IS NOT TRUE THEN
      RAISE EXCEPTION 'A product is no longer available. Please check the catalogue.';
    END IF;
    qty := split_part(line->>'quantity', ' ', 1)::integer;
    IF qty IS NULL OR qty < 1 OR coalesce(product.stock_qty, 0) < qty THEN
      RAISE EXCEPTION 'Insufficient stock for %. Please check the catalogue.', product.name;
    END IF;
    IF product.price IS DISTINCT FROM (line->>'price')::numeric
       OR line->>'quantity' IS DISTINCT FROM (qty::text || ' ' || product.unit)
       OR product.name IS DISTINCT FROM line->>'title' THEN
      RAISE EXCEPTION 'The product or price has changed. Please order again from the catalogue.';
    END IF;
    amount := amount + product.price * qty;
    UPDATE public.catalogue_items SET stock_qty = stock_qty - qty,
      is_available = stock_qty > qty WHERE id = product.id;
  END LOOP;
  IF amount IS DISTINCT FROM original.total_amount OR amount IS DISTINCT FROM p_expected_total THEN
    RAISE EXCEPTION 'The total has changed. Please order again from the catalogue.';
  END IF;

  INSERT INTO public.supplier_orders(farmer_id, supplier_id, items, total_amount, notes, status)
  VALUES (original.farmer_id, original.supplier_id, original.items, amount, original.notes, 'pending')
  RETURNING id INTO new_id;
  UPDATE public.supplier_orders SET resent_order_id = new_id WHERE id = original.id;
  RETURN new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.resend_declined_farmer_order(uuid,numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resend_declined_farmer_order(uuid,numeric) TO authenticated;
NOTIFY pgrst, 'reload schema';
