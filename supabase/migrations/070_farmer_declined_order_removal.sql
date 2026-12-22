ALTER TABLE public.supplier_orders
  ADD COLUMN IF NOT EXISTS farmer_deleted_at timestamptz;

CREATE OR REPLACE FUNCTION public.remove_declined_farmer_order(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.supplier_orders
  SET farmer_deleted_at = now()
  WHERE id = p_order_id
    AND farmer_id = auth.uid()
    AND status = 'cancelled'
    AND farmer_deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This declined order is no longer available.'
      USING ERRCODE = '42501';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.remove_declined_farmer_order(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_declined_farmer_order(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
