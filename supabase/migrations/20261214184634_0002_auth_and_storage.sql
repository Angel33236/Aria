create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'admin' check (role in ('admin')),
  created_at timestamptz not null default now()
);

alter table public.admin_users enable row level security;
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$ select exists (select 1 from public.admin_users where user_id = auth.uid()); $$;

drop policy if exists "Public can read visible profiles" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;
drop policy if exists "Users can insert own profile" on public.profiles;
drop policy if exists "Admins can update own profile" on public.profiles;
drop policy if exists "Admins can insert own profile" on public.profiles;
create policy "Public can read visible profiles" on public.profiles for select using (visible_publicly = true or public.is_admin());
create policy "Admins can update own profile" on public.profiles for update using (public.is_admin() and auth.uid() = id) with check (public.is_admin() and auth.uid() = id);
create policy "Admins can insert own profile" on public.profiles for insert with check (public.is_admin() and auth.uid() = id);

insert into storage.buckets (id, name, public) values ('profile-media', 'profile-media', true) on conflict (id) do nothing;
drop policy if exists "Admins can upload own profile media" on storage.objects;
drop policy if exists "Admins can update own profile media" on storage.objects;
drop policy if exists "Admins can delete own profile media" on storage.objects;
create policy "Admins can upload own profile media" on storage.objects for insert to authenticated with check (bucket_id = 'profile-media' and public.is_admin() and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Admins can update own profile media" on storage.objects for update to authenticated using (bucket_id = 'profile-media' and public.is_admin() and (storage.foldername(name))[1] = auth.uid()::text) with check (bucket_id = 'profile-media' and public.is_admin() and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Admins can delete own profile media" on storage.objects for delete to authenticated using (bucket_id = 'profile-media' and public.is_admin() and (storage.foldername(name))[1] = auth.uid()::text);

-- Después de crear una cuenta en Auth, asigna su UUID de usuario de forma explícita:
-- insert into public.admin_users (user_id) values ('UUID_DE_AUTH_USERS');;
