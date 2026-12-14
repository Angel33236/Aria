grant select on table public.profiles to anon, authenticated;
grant select on table public.profile_private to authenticated;

grant select on table public.products, public.fabrics, public.creations, public.business_settings
  to anon, authenticated;
grant insert, update, delete on table public.products, public.fabrics, public.creations
  to authenticated;
grant update on table public.business_settings to authenticated;
