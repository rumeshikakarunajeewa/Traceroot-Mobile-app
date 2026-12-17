ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS hidden_for uuid[] NOT NULL DEFAULT '{}'::uuid[];

CREATE OR REPLACE FUNCTION public.hide_message_conversation(p_partner_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  current_user_id uuid := auth.uid();
BEGIN
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required to hide a conversation.'
      USING ERRCODE = '42501';
  END IF;
  IF p_partner_id IS NULL OR p_partner_id = current_user_id THEN
    RAISE EXCEPTION 'A different conversation participant is required.';
  END IF;

  UPDATE public.messages
  SET hidden_for = array_append(COALESCE(hidden_for, '{}'::uuid[]), current_user_id)
  WHERE (
      (sender_id = current_user_id AND receiver_id = p_partner_id)
      OR (sender_id = p_partner_id AND receiver_id = current_user_id)
    )
    AND NOT (current_user_id = ANY(COALESCE(hidden_for, '{}'::uuid[])));
END;
$$;

REVOKE ALL ON FUNCTION public.hide_message_conversation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hide_message_conversation(uuid) TO authenticated;
