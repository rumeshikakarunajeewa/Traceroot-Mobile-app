CREATE OR REPLACE FUNCTION public.clear_notification_history(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Invalid notification owner';
  END IF;

  DELETE FROM public.notifications WHERE user_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.clear_notification_history(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_notification_history(uuid) TO authenticated;
