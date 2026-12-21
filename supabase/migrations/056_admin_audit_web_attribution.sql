-- ─────────────────────────────────────────────────────────────────
-- TraceRoot Migration: 056_admin_audit_web_attribution.sql
-- Description: Attribute admin audit log entries to the individual web
--              admin who acted.
--
--   Web admins share an actor profile (admin_id), so admin_id alone does not
--   say who acted. The web server sets `app.web_admin_id` (transaction-local)
--   before every write; this trigger copies it onto each audit row written in
--   that transaction — including rows written by existing RPCs and triggers.
-- ─────────────────────────────────────────────────────────────────

ALTER TABLE public.admin_audit_logs
  ADD COLUMN IF NOT EXISTS web_admin_id UUID REFERENCES admin_web.admin_users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'mobile'
    CHECK (source IN ('mobile', 'web', 'system'));

CREATE OR REPLACE FUNCTION public.stamp_admin_audit_web_admin()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_web_admin TEXT := NULLIF(current_setting('app.web_admin_id', true), '');
BEGIN
  IF v_web_admin IS NOT NULL THEN
    NEW.web_admin_id := v_web_admin::UUID;
    NEW.source := 'web';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_stamp_admin_audit_web_admin ON public.admin_audit_logs;
CREATE TRIGGER trg_stamp_admin_audit_web_admin
  BEFORE INSERT ON public.admin_audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.stamp_admin_audit_web_admin();

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created
  ON public.admin_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_web_admin
  ON public.admin_audit_logs (web_admin_id, created_at DESC);
