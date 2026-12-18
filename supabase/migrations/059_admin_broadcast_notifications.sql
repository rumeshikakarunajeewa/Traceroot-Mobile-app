-- ─────────────────────────────────────────────────────────────────
-- TraceRoot Migration: 059_admin_broadcast_notifications.sql
-- Description: Admin announcements to every member or to one role.
--
--   • notifications.type gains 'system' (admin announcements).
--   • admin_broadcasts keeps a history of what was sent, by whom, to how many.
--   • admin_broadcast_notification() writes one notification per recipient.
-- ─────────────────────────────────────────────────────────────────

-- 1. Allow the 'system' notification type ──────────────────────────
DO $$
DECLARE
  con_name TEXT;
BEGIN
  FOR con_name IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'notifications'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%type%'
  LOOP
    EXECUTE format('ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS %I', con_name);
  END LOOP;
END $$;

ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_type_check
  CHECK (type IN ('order', 'contract', 'message', 'verification', 'sync', 'system'));

-- 2. Broadcast history ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.admin_broadcasts (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title        TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 80),
  body         TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 3 AND 1000),
  target_role  TEXT CHECK (target_role IS NULL OR target_role IN ('farmer', 'buyer', 'supplier')),
  verified_only BOOLEAN NOT NULL DEFAULT FALSE,
  recipients   INTEGER NOT NULL DEFAULT 0,
  sent_by      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  web_admin_id UUID REFERENCES admin_web.admin_users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_broadcasts_created
  ON public.admin_broadcasts (created_at DESC);

ALTER TABLE public.admin_broadcasts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_broadcasts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.admin_broadcasts TO authenticated;

DROP POLICY IF EXISTS "Admins read broadcasts" ON public.admin_broadcasts;
CREATE POLICY "Admins read broadcasts"
  ON public.admin_broadcasts FOR SELECT TO authenticated
  USING (public.is_admin());

-- 3. Send ──────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_broadcast_notification(
  p_role TEXT,
  p_title TEXT,
  p_body TEXT,
  p_verified_only BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin UUID := public.admin_require('admin_broadcast_notification');
  v_role TEXT := NULLIF(NULLIF(btrim(COALESCE(p_role, '')), ''), 'all');
  v_title TEXT := btrim(COALESCE(p_title, ''));
  v_body TEXT := btrim(COALESCE(p_body, ''));
  v_web_admin TEXT := NULLIF(current_setting('app.web_admin_id', true), '');
  v_broadcast public.admin_broadcasts%ROWTYPE;
  v_count INTEGER;
BEGIN
  IF v_role IS NOT NULL AND v_role NOT IN ('farmer', 'buyer', 'supplier') THEN
    RAISE EXCEPTION 'Audience must be all, farmer, buyer or supplier.' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_title) NOT BETWEEN 3 AND 80 THEN
    RAISE EXCEPTION 'Title must be 3-80 characters.' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_body) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION 'Message must be 3-1000 characters.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.admin_broadcasts (title, body, target_role, verified_only, sent_by, web_admin_id)
  VALUES (v_title, v_body, v_role, COALESCE(p_verified_only, FALSE), v_admin, v_web_admin::UUID)
  RETURNING * INTO v_broadcast;

  INSERT INTO public.notifications (user_id, title, body, type, ref_id, ref_key)
  SELECT p.id, v_title, v_body, 'system', v_broadcast.id, 'broadcast:' || v_broadcast.id::TEXT
  FROM public.profiles p
  WHERE p.role IN ('farmer', 'buyer', 'supplier')
    AND (v_role IS NULL OR p.role = v_role)
    AND (NOT COALESCE(p_verified_only, FALSE) OR p.is_verified = TRUE);
  GET DIAGNOSTICS v_count = ROW_COUNT;

  UPDATE public.admin_broadcasts SET recipients = v_count
  WHERE id = v_broadcast.id
  RETURNING * INTO v_broadcast;

  INSERT INTO public.admin_audit_logs (admin_id, action, target_entity, target_id, details)
  VALUES (v_admin, 'BROADCAST_SENT', 'admin_broadcasts', v_broadcast.id::TEXT,
          jsonb_build_object('title', v_title, 'target_role', COALESCE(v_role, 'all'),
                             'verified_only', COALESCE(p_verified_only, FALSE),
                             'recipients', v_count));

  RETURN to_jsonb(v_broadcast);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_broadcast_notification(TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_broadcast_notification(TEXT, TEXT, TEXT, BOOLEAN) TO authenticated;
