ALTER TABLE public.supplier_orders
  ADD COLUMN IF NOT EXISTS supplier_deleted_at timestamptz;

CREATE OR REPLACE FUNCTION public.remove_completed_supplier_order(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.supplier_orders
  SET supplier_deleted_at = now()
  WHERE id = p_order_id
    AND supplier_id = auth.uid()
    AND status = 'delivered'
    AND supplier_deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This completed supplier order is no longer available.'
      USING ERRCODE = '42501';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.remove_completed_supplier_order(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_completed_supplier_order(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
