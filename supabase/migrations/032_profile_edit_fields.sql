-- Contact addresses are independent of the verified Supabase sign-in email.
alter table public.buyer_profiles add column if not exists contact_email text;
alter table public.supplier_profiles add column if not exists contact_email text;
alter table public.farmer_profiles add column if not exists farming_method text;
notify pgrst, 'reload schema';
