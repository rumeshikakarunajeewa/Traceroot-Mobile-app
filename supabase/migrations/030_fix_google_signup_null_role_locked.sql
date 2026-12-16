-- ─────────────────────────────────────────────────────────────────
-- TRACEROOT: FIX GOOGLE OAUTH SIGNUP ("Database error saving new user")
-- Google OAuth signups carry no 'role' in raw_user_meta_data, so
-- `NULL IN ('farmer', ...)` evaluated to NULL (not FALSE). That NULL was
-- written to profiles.role_locked (NOT NULL) and aborted the signup.
-- This recreates handle_new_user() with has_explicit_role coalesced to FALSE.
-- Safe and idempotent to run in Supabase SQL Editor.
-- ─────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  explicit_role TEXT;
  has_explicit_role BOOLEAN;
  user_role TEXT;
  user_name TEXT;
  user_email TEXT;
  user_avatar TEXT;
  existing_email_role TEXT;
BEGIN
  user_email := LOWER(TRIM(COALESCE(NEW.email, '')));

  IF user_email <> '' THEN
    SELECT role INTO existing_email_role
      FROM public.profiles
      WHERE LOWER(TRIM(email)) = user_email
        AND id <> NEW.id
      LIMIT 1;

    IF FOUND THEN
      RAISE EXCEPTION 'An account with email % is already registered as %. You cannot create another role account with the same email.',
        user_email, existing_email_role;
    END IF;
  END IF;

  explicit_role := NEW.raw_user_meta_data->>'role';
  has_explicit_role := COALESCE(explicit_role IN ('farmer', 'buyer', 'supplier', 'admin'), FALSE);
  user_role := CASE WHEN has_explicit_role THEN explicit_role ELSE 'buyer' END;

  user_name := COALESCE(
    NEW.raw_user_meta_data->>'full_name',
    NEW.raw_user_meta_data->>'name',
    split_part(user_email, '@', 1),
    'TraceRoot User'
  );
  user_avatar := COALESCE(
    NEW.raw_user_meta_data->>'avatar_url',
    NEW.raw_user_meta_data->>'picture'
  );

  INSERT INTO public.profiles (id, full_name, role, role_locked, email, phone, avatar_url)
  VALUES (
    NEW.id,
    user_name,
    user_role,
    has_explicit_role,
    user_email,
    NEW.raw_user_meta_data->>'phone',
    user_avatar
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name = COALESCE(NULLIF(public.profiles.full_name, ''), EXCLUDED.full_name),
    role = COALESCE(public.profiles.role, EXCLUDED.role),
    role_locked = public.profiles.role_locked,
    email = COALESCE(NULLIF(public.profiles.email, ''), EXCLUDED.email),
    avatar_url = COALESCE(public.profiles.avatar_url, EXCLUDED.avatar_url);

  IF has_explicit_role THEN
    IF user_role = 'farmer' THEN
      INSERT INTO public.farmer_profiles (id, farming_type, farm_name, farmer_name)
      VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data->>'farming_type', 'open_field'),
        COALESCE(NEW.raw_user_meta_data->>'farm_name', ''),
        user_name
      )
      ON CONFLICT (id) DO UPDATE SET
        farmer_name = COALESCE(NULLIF(farmer_profiles.farmer_name, ''), EXCLUDED.farmer_name);

    ELSIF user_role = 'buyer' THEN
      INSERT INTO public.buyer_profiles (id, buyer_type, company_name, buyer_name)
      VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data->>'buyer_type', 'supermarket'),
        COALESCE(NEW.raw_user_meta_data->>'company_name', ''),
        user_name
      )
      ON CONFLICT (id) DO UPDATE SET
        buyer_name = COALESCE(NULLIF(buyer_profiles.buyer_name, ''), EXCLUDED.buyer_name);

    ELSIF user_role = 'supplier' THEN
      INSERT INTO public.supplier_profiles (id, company_name, supplier_name)
      VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data->>'company_name', ''),
        user_name
      )
      ON CONFLICT (id) DO UPDATE SET
        supplier_name = COALESCE(NULLIF(supplier_profiles.supplier_name, ''), EXCLUDED.supplier_name);
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

NOTIFY pgrst, 'reload schema';
