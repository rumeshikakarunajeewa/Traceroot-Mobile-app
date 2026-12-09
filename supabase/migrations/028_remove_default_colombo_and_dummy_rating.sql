-- ─────────────────────────────────────────────────────────────────
-- TRACEROOT REMOVE DEFAULT COLOMBO LOCATION & DUMMY RATING MIGRATION
-- Ensures newly created supplier_profiles rows do not receive a
-- hardcoded dummy 5.0 rating by default.
-- Safe to run multiple times (idempotent).
-- ─────────────────────────────────────────────────────────────────

ALTER TABLE IF EXISTS public.supplier_profiles
  ALTER COLUMN rating DROP DEFAULT;

NOTIFY pgrst, 'reload schema';
