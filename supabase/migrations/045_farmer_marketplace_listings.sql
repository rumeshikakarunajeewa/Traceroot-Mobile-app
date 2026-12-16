-- Migration 045: Farmers publish their own produce to the buyer marketplace.
--
-- harvest_listings already exists (001) and is read by the buyer marketplace and
-- place_buyer_order (017). This migration makes it safe for farmers to write to it:
--   * farmers can only list harvests they own, and only manage their own listings
--   * price / quantity / title / unit are validated server-side
--   * one live listing per harvest
--   * harvests.is_listed mirrors whether the harvest has a live listing
--   * buyers (and anyone) only see live listings

-- 1. Extra columns -----------------------------------------------------------
ALTER TABLE public.harvest_listings
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'Vegetables',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.harvest_listings
  DROP CONSTRAINT IF EXISTS harvest_listings_category_check;
ALTER TABLE public.harvest_listings
  ADD CONSTRAINT harvest_listings_category_check
  CHECK (category IN ('Vegetables', 'Fruits', 'Spices', 'Grains', 'Tubers'));

-- 2. One live listing per harvest (pause older duplicates first) -------------
WITH ranked AS (
  SELECT id,
         ROW_NUMBER() OVER (PARTITION BY harvest_id ORDER BY created_at DESC) AS rn
  FROM public.harvest_listings
  WHERE is_active = TRUE
)
UPDATE public.harvest_listings l
SET is_active = FALSE
FROM ranked r
WHERE l.id = r.id AND r.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS uq_harvest_listings_one_active_per_harvest
  ON public.harvest_listings (harvest_id)
  WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_harvest_listings_active_created
  ON public.harvest_listings (created_at DESC)
  WHERE is_active = TRUE;

-- 3. Validation trigger ------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_harvest_listing()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_harvest_owner UUID;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.farmer_id IS DISTINCT FROM OLD.farmer_id
       OR NEW.harvest_id IS DISTINCT FROM OLD.harvest_id THEN
      RAISE EXCEPTION 'A listing cannot be moved to another farmer or crop.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  -- Ownership: the listed harvest must belong to the listing farmer, and a
  -- signed-in non-admin caller can only write listings for themselves.
  IF TG_OP = 'INSERT' THEN
    SELECT farmer_id INTO v_harvest_owner
    FROM public.harvests
    WHERE id = NEW.harvest_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'The crop for this listing was not found.'
        USING ERRCODE = 'P0002';
    END IF;

    IF v_harvest_owner IS DISTINCT FROM NEW.farmer_id THEN
      RAISE EXCEPTION 'You can only publish your own crops.'
        USING ERRCODE = '42501';
    END IF;

    IF v_actor IS NOT NULL AND v_actor <> NEW.farmer_id AND NOT public.is_admin() THEN
      RAISE EXCEPTION 'You can only publish listings for your own account.'
        USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.profiles WHERE id = NEW.farmer_id AND role = 'farmer'
    ) THEN
      RAISE EXCEPTION 'Only farmer accounts can publish to the marketplace.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Field validation (only when a value is set or changed, so the order RPC's
  -- stock decrement never trips over legacy rows)
  IF TG_OP = 'INSERT' OR NEW.title IS DISTINCT FROM OLD.title THEN
    NEW.title := btrim(NEW.title);
    IF char_length(NEW.title) < 2 OR char_length(NEW.title) > 80 THEN
      RAISE EXCEPTION 'Listing title must be 2-80 characters.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' OR NEW.description IS DISTINCT FROM OLD.description THEN
    NEW.description := NULLIF(btrim(COALESCE(NEW.description, '')), '');
    IF NEW.description IS NOT NULL AND char_length(NEW.description) > 500 THEN
      RAISE EXCEPTION 'Listing description must be 500 characters or fewer.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' OR NEW.price_per_unit IS DISTINCT FROM OLD.price_per_unit THEN
    IF NEW.price_per_unit IS NULL OR NEW.price_per_unit <= 0 OR NEW.price_per_unit > 1000000 THEN
      RAISE EXCEPTION 'Price must be between 0.01 and 1,000,000 LKR.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' OR NEW.unit IS DISTINCT FROM OLD.unit THEN
    NEW.unit := lower(btrim(COALESCE(NEW.unit, 'kg')));
    IF NEW.unit NOT IN ('kg', 'g', 'piece', 'bunch', 'box') THEN
      RAISE EXCEPTION 'Unit must be one of kg, g, piece, bunch or box.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF NEW.available_qty IS NULL OR NEW.available_qty < 0 OR NEW.available_qty > 1000000 THEN
    RAISE EXCEPTION 'Available quantity must be between 0 and 1,000,000.'
      USING ERRCODE = '22023';
  END IF;

  -- A sold-out listing cannot be live
  IF NEW.available_qty = 0 THEN
    NEW.is_active := FALSE;
  END IF;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_harvest_listing ON public.harvest_listings;
CREATE TRIGGER trg_validate_harvest_listing
  BEFORE INSERT OR UPDATE ON public.harvest_listings
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_harvest_listing();

-- Deleting a listing would cascade-delete legacy buyer_orders rows; refuse instead.
CREATE OR REPLACE FUNCTION public.protect_ordered_harvest_listing()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.buyer_orders WHERE listing_id = OLD.id) THEN
    RAISE EXCEPTION 'This listing has orders linked to it. Pause it instead of deleting.'
      USING ERRCODE = '23503';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_ordered_harvest_listing ON public.harvest_listings;
CREATE TRIGGER trg_protect_ordered_harvest_listing
  BEFORE DELETE ON public.harvest_listings
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_ordered_harvest_listing();

-- 4. Keep harvests.is_listed in sync -----------------------------------------
CREATE OR REPLACE FUNCTION public.sync_harvest_is_listed()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_harvest_id UUID := COALESCE(NEW.harvest_id, OLD.harvest_id);
BEGIN
  UPDATE public.harvests h
  SET is_listed = EXISTS (
    SELECT 1 FROM public.harvest_listings l
    WHERE l.harvest_id = v_harvest_id AND l.is_active = TRUE
  )
  WHERE h.id = v_harvest_id;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_harvest_is_listed ON public.harvest_listings;
CREATE TRIGGER trg_sync_harvest_is_listed
  AFTER INSERT OR UPDATE OR DELETE ON public.harvest_listings
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_harvest_is_listed();

-- Backfill: is_listed now means "has a live marketplace listing"
UPDATE public.harvests h
SET is_listed = EXISTS (
  SELECT 1 FROM public.harvest_listings l
  WHERE l.harvest_id = h.id AND l.is_active = TRUE
);

-- 5. Row level security ------------------------------------------------------
ALTER TABLE public.harvest_listings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public reads active listings" ON public.harvest_listings;
CREATE POLICY "Public reads active listings"
  ON public.harvest_listings FOR SELECT
  USING (is_active = TRUE);

DROP POLICY IF EXISTS "Farmer manages own listings" ON public.harvest_listings;

DROP POLICY IF EXISTS "Farmer reads own listings" ON public.harvest_listings;
CREATE POLICY "Farmer reads own listings"
  ON public.harvest_listings FOR SELECT
  TO authenticated
  USING (auth.uid() = farmer_id);

DROP POLICY IF EXISTS "Farmer publishes own listings" ON public.harvest_listings;
CREATE POLICY "Farmer publishes own listings"
  ON public.harvest_listings FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = farmer_id
    AND EXISTS (
      SELECT 1 FROM public.harvests h
      WHERE h.id = harvest_id AND h.farmer_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Farmer updates own listings" ON public.harvest_listings;
CREATE POLICY "Farmer updates own listings"
  ON public.harvest_listings FOR UPDATE
  TO authenticated
  USING (auth.uid() = farmer_id)
  WITH CHECK (auth.uid() = farmer_id);

DROP POLICY IF EXISTS "Farmer deletes own listings" ON public.harvest_listings;
CREATE POLICY "Farmer deletes own listings"
  ON public.harvest_listings FOR DELETE
  TO authenticated
  USING (auth.uid() = farmer_id);

DROP POLICY IF EXISTS "Admin manages listings" ON public.harvest_listings;
CREATE POLICY "Admin manages listings"
  ON public.harvest_listings FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 6. Realtime (017 adds the table to the publication; make sure it is there) --
ALTER TABLE public.harvest_listings REPLICA IDENTITY FULL;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'harvest_listings'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.harvest_listings;
  END IF;
END $$;
