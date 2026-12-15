-- ─────────────────────────────────────────────────────────────────
-- TraceRoot Migration: 040_promote_admin_account.sql
-- Description: Makes the app's administrator a real Supabase account.
--
--   Previously the admin "signed in" with a local-only fake session, so every
--   admin database call ran as an anonymous user and the admin-only functions
--   (admin_members, admin_user_details, ...) answered "permission denied".
--   The app now signs the admin in with Supabase Auth; public.is_admin()
--   accepts that session once the account's profiles.role is 'admin'.
--
--   BEFORE running this migration, create the account once:
--     Supabase Dashboard → Authentication → Users → Add user → Create new user
--       Email:    the admin email in frontend/src/constants/adminConfig.ts
--       Password: the admin password you sign in with
--       Auto Confirm User: ON
--
--   This migration then sets that account's role to 'admin' (and locks it),
--   bypassing the role-lock trigger for this one row, and removes any
--   farmer/buyer/supplier sub-profile the signup trigger may have created.
--   Safe to re-run.
-- ─────────────────────────────────────────────────────────────────

DO $$
DECLARE
  v_admin_email CONSTANT TEXT := 'admin@traceroot.com';
  v_user_id UUID;
BEGIN
  SELECT id INTO v_user_id
  FROM auth.users
  WHERE lower(email) = lower(v_admin_email)
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION
      'Admin account % not found in auth.users. Create it first (Authentication → Users → Add user, Auto Confirm ON), then re-run this migration.',
      v_admin_email;
  END IF;

  -- Ensure the profile row exists (the signup trigger normally creates it).
  INSERT INTO public.profiles (id, full_name, role, role_locked, email)
  VALUES (v_user_id, 'TraceRoot Admin', 'admin', TRUE, v_admin_email)
  ON CONFLICT (id) DO NOTHING;

  -- The role-lock trigger blocks role changes on locked profiles; skip it for
  -- this single administrative update.
  ALTER TABLE public.profiles DISABLE TRIGGER trg_enforce_immutable_user_role;

  UPDATE public.profiles
  SET role = 'admin',
      role_locked = TRUE,
      is_verified = TRUE,
      full_name = COALESCE(NULLIF(full_name, ''), 'TraceRoot Admin')
  WHERE id = v_user_id;

  ALTER TABLE public.profiles ENABLE TRIGGER trg_enforce_immutable_user_role;

  -- An admin is not a farmer, buyer or supplier.
  DELETE FROM public.farmer_profiles WHERE id = v_user_id;
  DELETE FROM public.buyer_profiles WHERE id = v_user_id;
  DELETE FROM public.supplier_profiles WHERE id = v_user_id;

  RAISE NOTICE 'Admin role granted to %', v_admin_email;
END $$;
