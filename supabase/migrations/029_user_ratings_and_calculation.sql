-- ─────────────────────────────────────────────────────────────────
-- TRACEROOT USER RATINGS & AUTOMATIC RATING CALCULATION
-- 1. Adds rating DECIMAL(3,2) DEFAULT 0 and rating_count INTEGER DEFAULT 0
--    across profiles, farmer_profiles, supplier_profiles, and buyer_profiles.
-- 2. Creates public.user_ratings for peer-to-peer 1-5 star ratings & reviews.
-- 3. Adds PostgreSQL trigger public.recalculate_user_rating() to automatically
--    compute COALESCE(ROUND(AVG(rating)::numeric, 1), 0) and COUNT(*).
-- Safe to run multiple times (idempotent).
-- ─────────────────────────────────────────────────────────────────

-- 1. Ensure rating & rating_count columns default to 0 on all profile tables
ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS rating DECIMAL(3,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS rating_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE IF EXISTS public.farmer_profiles
  ADD COLUMN IF NOT EXISTS rating DECIMAL(3,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS rating_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE IF EXISTS public.supplier_profiles
  ADD COLUMN IF NOT EXISTS rating DECIMAL(3,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS rating_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE IF EXISTS public.buyer_profiles
  ADD COLUMN IF NOT EXISTS rating DECIMAL(3,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS rating_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE IF EXISTS public.supplier_profiles
  ALTER COLUMN rating SET DEFAULT 0;

UPDATE public.profiles SET rating = 0 WHERE rating IS NULL;
UPDATE public.farmer_profiles SET rating = 0 WHERE rating IS NULL;
UPDATE public.supplier_profiles SET rating = 0 WHERE rating IS NULL;
UPDATE public.buyer_profiles SET rating = 0 WHERE rating IS NULL;

-- 2. Peer-to-peer user ratings table
CREATE TABLE IF NOT EXISTS public.user_ratings (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reviewer_id    UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reviewer_role  TEXT NOT NULL CHECK (reviewer_role IN ('farmer', 'buyer', 'supplier')),
  target_role    TEXT NOT NULL CHECK (target_role IN ('farmer', 'buyer', 'supplier')),
  rating         INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  review_text    TEXT NOT NULL DEFAULT '',
  context_type   TEXT CHECK (context_type IN ('buyer_order', 'supplier_order', 'buyback_agreement', 'direct')),
  context_id     TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT user_ratings_no_self_rating CHECK (reviewer_id <> target_user_id),
  CONSTRAINT user_ratings_unique_pair UNIQUE (reviewer_id, target_user_id)
);

CREATE INDEX IF NOT EXISTS idx_user_ratings_target_user
  ON public.user_ratings (target_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_ratings_reviewer
  ON public.user_ratings (reviewer_id);

-- 3. Enable RLS policies
ALTER TABLE IF EXISTS public.user_ratings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can view user ratings" ON public.user_ratings;
CREATE POLICY "Anyone can view user ratings"
  ON public.user_ratings FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can insert own ratings" ON public.user_ratings;
CREATE POLICY "Users can insert own ratings"
  ON public.user_ratings FOR INSERT
  WITH CHECK (auth.uid() = reviewer_id AND reviewer_id <> target_user_id);

DROP POLICY IF EXISTS "Users can update own ratings" ON public.user_ratings;
CREATE POLICY "Users can update own ratings"
  ON public.user_ratings FOR UPDATE
  USING (auth.uid() = reviewer_id)
  WITH CHECK (auth.uid() = reviewer_id AND reviewer_id <> target_user_id);

DROP POLICY IF EXISTS "Users can delete own ratings" ON public.user_ratings;
CREATE POLICY "Users can delete own ratings"
  ON public.user_ratings FOR DELETE
  USING (auth.uid() = reviewer_id);

-- 4. Automatic rating calculation trigger function
CREATE OR REPLACE FUNCTION public.recalculate_user_rating()
RETURNS TRIGGER AS $$
DECLARE
  v_target_id UUID;
  v_avg DECIMAL(3,2);
  v_cnt INTEGER;
BEGIN
  v_target_id := COALESCE(NEW.target_user_id, OLD.target_user_id);

  SELECT
    COALESCE(ROUND(AVG(rating)::numeric, 1), 0),
    COUNT(*)::INTEGER
  INTO v_avg, v_cnt
  FROM public.user_ratings
  WHERE target_user_id = v_target_id;

  UPDATE public.profiles
  SET rating = v_avg,
      rating_count = v_cnt,
      updated_at = NOW()
  WHERE id = v_target_id;

  UPDATE public.farmer_profiles
  SET rating = v_avg,
      rating_count = v_cnt,
      updated_at = NOW()
  WHERE id = v_target_id;

  UPDATE public.supplier_profiles
  SET rating = v_avg,
      rating_count = v_cnt,
      updated_at = NOW()
  WHERE id = v_target_id;

  UPDATE public.buyer_profiles
  SET rating = v_avg,
      rating_count = v_cnt,
      updated_at = NOW()
  WHERE id = v_target_id;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_recalculate_user_rating ON public.user_ratings;
CREATE TRIGGER trg_recalculate_user_rating
  AFTER INSERT OR UPDATE OR DELETE ON public.user_ratings
  FOR EACH ROW
  EXECUTE FUNCTION public.recalculate_user_rating();

-- 5. Recalculate any existing rows cleanly (0 if unrated)
UPDATE public.profiles p
SET
  rating = COALESCE(sub.avg_rating, 0),
  rating_count = COALESCE(sub.cnt, 0)
FROM (
  SELECT target_user_id, ROUND(AVG(rating)::numeric, 1) AS avg_rating, COUNT(*)::INTEGER AS cnt
  FROM public.user_ratings
  GROUP BY target_user_id
) sub
WHERE p.id = sub.target_user_id;

UPDATE public.profiles p
SET rating = 0, rating_count = 0
WHERE NOT EXISTS (
  SELECT 1 FROM public.user_ratings ur WHERE ur.target_user_id = p.id
);

UPDATE public.farmer_profiles fp
SET rating = COALESCE(p.rating, 0), rating_count = COALESCE(p.rating_count, 0)
FROM public.profiles p WHERE fp.id = p.id;

UPDATE public.supplier_profiles sp
SET rating = COALESCE(p.rating, 0), rating_count = COALESCE(p.rating_count, 0)
FROM public.profiles p WHERE sp.id = p.id;

UPDATE public.buyer_profiles bp
SET rating = COALESCE(p.rating, 0), rating_count = COALESCE(p.rating_count, 0)
FROM public.profiles p WHERE bp.id = p.id;

NOTIFY pgrst, 'reload schema';
