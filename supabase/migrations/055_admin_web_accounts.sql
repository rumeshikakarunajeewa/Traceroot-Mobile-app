-- ─────────────────────────────────────────────────────────────────
-- TraceRoot Migration: 055_admin_web_accounts.sql
-- Description: Accounts and sessions for the Next.js admin web system.
--
--   Web admins sign in with their own email + password (bcrypt hash kept
--   here), not with Supabase Auth. Each web admin acts in the database
--   through an "actor" profile — a profiles row with role 'admin' (by
--   default the admin@traceroot.com account from migration 040) — so the
--   existing is_admin()/auth.uid() based RPCs and triggers keep working.
--
--   The admin_web schema is reachable only by the server's direct
--   Postgres connection. The mobile app's anon/authenticated API roles get
--   no access at all.
-- ─────────────────────────────────────────────────────────────────

CREATE SCHEMA IF NOT EXISTS admin_web;

REVOKE ALL ON SCHEMA admin_web FROM PUBLIC;
REVOKE ALL ON SCHEMA admin_web FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS admin_web.admin_users (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email            TEXT NOT NULL,
  full_name        TEXT NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 2 AND 80),
  password_hash    TEXT NOT NULL,
  role             TEXT NOT NULL DEFAULT 'admin'
                   CHECK (role IN ('super_admin', 'admin', 'viewer')),
  actor_profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  failed_logins    INTEGER NOT NULL DEFAULT 0,
  locked_until     TIMESTAMPTZ,
  last_login_at    TIMESTAMPTZ,
  created_by       UUID REFERENCES admin_web.admin_users(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_admin_users_email
  ON admin_web.admin_users (lower(email));

CREATE TABLE IF NOT EXISTS admin_web.admin_sessions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id    UUID NOT NULL REFERENCES admin_web.admin_users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  ip_address  TEXT,
  user_agent  TEXT
);

CREATE INDEX IF NOT EXISTS idx_admin_sessions_admin
  ON admin_web.admin_sessions (admin_id, created_at DESC);

-- The actor profile must really be an admin profile.
CREATE OR REPLACE FUNCTION admin_web.check_actor_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = NEW.actor_profile_id AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'actor_profile_id must reference a profile with role admin.'
      USING ERRCODE = '22023';
  END IF;
  NEW.email := lower(btrim(NEW.email));
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_admin_users_actor ON admin_web.admin_users;
CREATE TRIGGER trg_admin_users_actor
  BEFORE INSERT OR UPDATE ON admin_web.admin_users
  FOR EACH ROW
  EXECUTE FUNCTION admin_web.check_actor_profile();

-- Keep the mobile API away from these tables even if grants change later.
ALTER TABLE admin_web.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_web.admin_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA admin_web FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA admin_web FROM PUBLIC, anon, authenticated;
