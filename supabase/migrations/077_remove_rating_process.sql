DROP TRIGGER IF EXISTS trg_recalculate_user_rating ON public.user_ratings;
DROP TABLE IF EXISTS public.user_ratings CASCADE;
DROP FUNCTION IF EXISTS public.recalculate_user_rating();

ALTER TABLE public.profiles DROP COLUMN IF EXISTS rating CASCADE;
ALTER TABLE public.profiles DROP COLUMN IF EXISTS rating_count CASCADE;
ALTER TABLE public.farmer_profiles DROP COLUMN IF EXISTS rating CASCADE;
ALTER TABLE public.farmer_profiles DROP COLUMN IF EXISTS rating_count CASCADE;
ALTER TABLE public.supplier_profiles DROP COLUMN IF EXISTS rating CASCADE;
ALTER TABLE public.supplier_profiles DROP COLUMN IF EXISTS rating_count CASCADE;
ALTER TABLE public.buyer_profiles DROP COLUMN IF EXISTS rating CASCADE;
ALTER TABLE public.buyer_profiles DROP COLUMN IF EXISTS rating_count CASCADE;
