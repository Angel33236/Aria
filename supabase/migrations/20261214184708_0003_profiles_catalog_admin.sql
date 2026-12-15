create table if not exists public.profile_private (
  id uuid primary key references auth.users(id) on delete cascade,
  last_name text not null default '',
  phone text not null default '',
  personal_info text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.profile_private enable row level security;
revoke all on table public.profile_private from public, anon;
drop policy if exists "Users can read own private profile" on public.profile_private;
drop policy if exists "Users can insert own private profile" on public.profile_private;
drop policy if exists "Users can update own private profile" on public.profile_private;
create policy "Users can read own private profile"
  on public.profile_private for select to authenticated
  using (auth.uid() = id);
create policy "Users can insert own private profile"
  on public.profile_private for insert to authenticated
  with check (auth.uid() = id);
create policy "Users can update own private profile"
  on public.profile_private for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.admin_users
    where user_id = auth.uid()
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
revoke all on table public.admin_users from public, anon, authenticated;

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(coalesce(new.email, ''), '@', 1))
  )
  on conflict (id) do nothing;
  insert into public.profile_private (id, last_name, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'last_name', ''),
    coalesce(new.raw_user_meta_data ->> 'phone', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.create_profile_for_new_user() from public, anon, authenticated;

drop trigger if exists create_profile_after_signup on auth.users;
create trigger create_profile_after_signup
  after insert on auth.users
  for each row execute function public.create_profile_for_new_user();

insert into public.profiles (id, display_name)
select
  users.id,
  coalesce(nullif(trim(users.raw_user_meta_data ->> 'display_name'), ''), split_part(coalesce(users.email, ''), '@', 1))
from auth.users as users
on conflict (id) do nothing;

insert into public.profile_private (id, last_name, phone)
select
  users.id,
  coalesce(users.raw_user_meta_data ->> 'last_name', ''),
  coalesce(users.raw_user_meta_data ->> 'phone', '')
from auth.users as users
on conflict (id) do nothing;

update public.profiles
set photo_url = regexp_replace(photo_url, '^https?://[^/]+/storage/v1/object/public/profile-media/', '')
where photo_url ~ '^https?://[^/]+/storage/v1/object/public/profile-media/';
update public.profiles
set cover_url = regexp_replace(cover_url, '^https?://[^/]+/storage/v1/object/public/profile-media/', '')
where cover_url ~ '^https?://[^/]+/storage/v1/object/public/profile-media/';

drop policy if exists "Public can read visible profiles" on public.profiles;
drop policy if exists "Users can read own profile" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;
drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Public can read visible profiles"
  on public.profiles for select
  using (visible_publicly = true or auth.uid() = id);
create policy "Users can insert own profile"
  on public.profiles for insert to authenticated
  with check (auth.uid() = id);
create policy "Users can update own profile"
  on public.profiles for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

create or replace function public.save_own_profile(
  p_display_name text,
  p_last_name text,
  p_phone text,
  p_personal_info text,
  p_photo_url text,
  p_cover_url text,
  p_bio text,
  p_specialty text,
  p_profile_color text,
  p_visible_publicly boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  owner_id uuid := auth.uid();
begin
  if owner_id is null then
    raise exception 'Authentication required';
  end if;
  if nullif(trim(p_display_name), '') is null then
    raise exception 'Display name is required';
  end if;

  insert into public.profiles (
    id, display_name, photo_url, cover_url, bio, specialty, profile_color, visible_publicly, updated_at
  )
  values (
    owner_id, trim(p_display_name), p_photo_url, p_cover_url, coalesce(p_bio, ''),
    coalesce(p_specialty, ''), coalesce(p_profile_color, '#dfa9bb'), coalesce(p_visible_publicly, false), now()
  )
  on conflict (id) do update set
    display_name = excluded.display_name,
    photo_url = excluded.photo_url,
    cover_url = excluded.cover_url,
    bio = excluded.bio,
    specialty = excluded.specialty,
    profile_color = excluded.profile_color,
    visible_publicly = excluded.visible_publicly,
    updated_at = now();

  insert into public.profile_private (id, last_name, phone, personal_info, updated_at)
  values (
    owner_id, coalesce(p_last_name, ''), coalesce(p_phone, ''), coalesce(p_personal_info, ''), now()
  )
  on conflict (id) do update set
    last_name = excluded.last_name,
    phone = excluded.phone,
    personal_info = excluded.personal_info,
    updated_at = now();
end;
$$;

revoke all on function public.save_own_profile(text, text, text, text, text, text, text, text, text, boolean) from public, anon;
grant execute on function public.save_own_profile(text, text, text, text, text, text, text, text, text, boolean) to authenticated;

drop policy if exists "Admins can upload own profile media" on storage.objects;
drop policy if exists "Admins can update own profile media" on storage.objects;
drop policy if exists "Admins can delete own profile media" on storage.objects;
drop policy if exists "Users can upload own profile media" on storage.objects;
drop policy if exists "Users can update own profile media" on storage.objects;
drop policy if exists "Users can delete own profile media" on storage.objects;
create policy "Users can upload own profile media"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'profile-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users can update own profile media"
  on storage.objects for update to authenticated
  using (bucket_id = 'profile-media' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'profile-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users can delete own profile media"
  on storage.objects for delete to authenticated
  using (bucket_id = 'profile-media' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Users can read permitted profile media" on storage.objects;
create policy "Users can read permitted profile media"
  on storage.objects for select
  using (
    bucket_id = 'profile-media'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1
        from public.profiles
        where profiles.id::text = (storage.foldername(name))[1]
          and profiles.visible_publicly = true
      )
    )
  );
update storage.buckets set public = false where id = 'profile-media';

create table if not exists public.products (
  id text primary key,
  name text not null,
  category text not null,
  price numeric(10, 2) not null check (price >= 0),
  image_url text not null default '',
  tone text not null default '',
  description text not null default '',
  keywords text[] not null default '{}',
  available boolean not null default true,
  published boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.fabrics (
  id text primary key,
  name text not null,
  detail text not null default '',
  image_url text not null default '',
  color text not null default '',
  published boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.creations (
  id text primary key,
  title text not null,
  description text not null default '',
  photo_url text not null default '',
  published boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.business_settings (
  id text primary key check (id = 'main'),
  brand_name text not null default 'ARIA Costura Artesanal',
  description text not null default '',
  contact_email text not null default '',
  instagram_url text not null default '',
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

insert into public.business_settings (id, description, contact_email, instagram_url)
values ('main', 'Creaciones textiles hechas con cariño.', 'aria.costuraa@gmail.com', 'https://www.instagram.com/aria.costura')
on conflict (id) do nothing;

insert into public.products (id, name, category, price, image_url, tone, description, keywords, available, published, sort_order)
values
  ('cuelgamovil-vichy', 'Cuelgamóvil Vichy', 'Cuelgamóviles', 18, '/img/cuelgamovil-rosa.jpeg', 'Rosa empolvado', 'Una cinta ligera y alegre para llevar tu móvil siempre contigo.', array['cuelgamóvil','móvil','vichy','rosa'], true, true, 1),
  ('funda-nudo', 'Funda con nudo', 'Fundas de ordenador', 32, '/img/fundas.jpeg', 'Vichy pastel', 'Funda acolchada con cierre de nudo, pensada para proteger tus dispositivos.', array['funda','ordenador','ipad','protección'], true, true, 2),
  ('cinta-llaves', 'Cinta para llaves', 'Cuelgallaves', 14, '/img/cinta-rosa.jpeg', 'Rosa chicle', 'Una cinta de muñeca cómoda para tener tus llaves localizadas.', array['cuelgallaves','llaves','cinta','rosa'], true, true, 3)
on conflict (id) do nothing;

insert into public.fabrics (id, name, detail, image_url, color, published, sort_order)
values
  ('vichy-rosa', 'Vichy rosa', 'Rosa · Cuadros', '/img/fundas.jpeg', 'Rosa', true, 1),
  ('vichy-azul', 'Vichy azul', 'Azul cielo · Cuadros', '/img/fundas.jpeg', 'Azul', true, 2),
  ('vichy-verde', 'Vichy verde', 'Verde salvia · Cuadros', '/img/fundas.jpeg', 'Verde', true, 3),
  ('vichy-lila', 'Vichy lila', 'Lila · Cuadros', '/img/fundas.jpeg', 'Lila', true, 4)
on conflict (id) do nothing;

alter table public.products enable row level security;
alter table public.fabrics enable row level security;
alter table public.creations enable row level security;
alter table public.business_settings enable row level security;

drop policy if exists "Public can read published products" on public.products;
drop policy if exists "Admins can manage products" on public.products;
create policy "Public can read published products"
  on public.products for select
  using (published = true);
create policy "Admins can manage products"
  on public.products for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Public can read published fabrics" on public.fabrics;
drop policy if exists "Admins can manage fabrics" on public.fabrics;
create policy "Public can read published fabrics"
  on public.fabrics for select
  using (published = true);
create policy "Admins can manage fabrics"
  on public.fabrics for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Public can read published creations" on public.creations;
drop policy if exists "Admins can manage creations" on public.creations;
create policy "Public can read published creations"
  on public.creations for select
  using (published = true);
create policy "Admins can manage creations"
  on public.creations for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Public can read business settings" on public.business_settings;
drop policy if exists "Admins can update business settings" on public.business_settings;
create policy "Public can read business settings"
  on public.business_settings for select
  using (true);
create policy "Admins can update business settings"
  on public.business_settings for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

insert into storage.buckets (id, name, public)
values ('catalog-media', 'catalog-media', true)
on conflict (id) do update set public = excluded.public;

drop policy if exists "Admins can upload catalog media" on storage.objects;
drop policy if exists "Admins can update catalog media" on storage.objects;
drop policy if exists "Admins can delete catalog media" on storage.objects;
create policy "Admins can upload catalog media"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'catalog-media' and public.is_admin() and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Admins can update catalog media"
  on storage.objects for update to authenticated
  using (bucket_id = 'catalog-media' and public.is_admin() and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'catalog-media' and public.is_admin() and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Admins can delete catalog media"
  on storage.objects for delete to authenticated
  using (bucket_id = 'catalog-media' and public.is_admin() and (storage.foldername(name))[1] = auth.uid()::text);

create or replace function public.list_registered_users()
returns table (user_id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz)
language plpgsql
stable
security definer
set search_path = public, auth, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'Administrator access required';
  end if;

  return query
    select users.id, users.email::text, users.created_at, users.last_sign_in_at
    from auth.users as users
    order by users.created_at desc;
end;
$$;

revoke all on function public.list_registered_users() from public, anon;
grant execute on function public.list_registered_users() to authenticated;;
