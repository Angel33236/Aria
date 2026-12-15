-- No service key is exposed to the browser. Deletions require an exact confirmation.
create or replace function public.admin_account_list()
returns table (user_id uuid, email text, created_at timestamptz, last_sign_in_at timestamptz, is_staff boolean, confirmed boolean)
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  if auth.uid() is null or public.is_admin() is not true then
    raise exception using errcode='42501', message='Se requieren permisos de administración.';
  end if;
  return query select u.id, u.email::text, u.created_at, u.last_sign_in_at,
    exists(select 1 from public.admin_users a where a.user_id=u.id), u.email_confirmed_at is not null
    from auth.users u where u.deleted_at is null order by u.created_at desc;
end;
$$;

-- Authorize Storage cleanup only for the confirmed account and the requesting admin.
create table if not exists public.account_media_cleanup (
  account_id uuid primary key references auth.users(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);
alter table public.account_media_cleanup enable row level security;
revoke all on public.account_media_cleanup from public, anon, authenticated;

create or replace function public.admin_media_cleanup_allowed(path text)
returns boolean language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select public.is_admin() is true and exists (
    select 1 from public.account_media_cleanup c
    where c.account_id::text=split_part(path,'/',1) and c.requested_by=auth.uid()
      and c.expires_at>now() and c.account_id<>auth.uid()
      and not exists(select 1 from public.admin_users a where a.user_id=c.account_id)
  );
$$;

drop policy if exists "ARIA confirmed account cleanup read" on storage.objects;
create policy "ARIA confirmed account cleanup read" on storage.objects for select to authenticated
  using (bucket_id='profile-media' and public.admin_media_cleanup_allowed(name));
drop policy if exists "ARIA confirmed account cleanup delete" on storage.objects;
create policy "ARIA confirmed account cleanup delete" on storage.objects for delete to authenticated
  using (bucket_id='profile-media' and public.admin_media_cleanup_allowed(name));

create or replace function public.admin_delete_customer(p_id uuid, p_confirmation text)
returns text[] language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  target_email text;
  files text[];
begin
  if auth.uid() is null or public.is_admin() is not true or p_id=auth.uid() then
    raise exception using errcode='42501', message='No se permite eliminar esta cuenta.';
  end if;
  select u.email into target_email from auth.users u where u.id=p_id for update;
  if not found or nullif(target_email,'') is null or p_confirmation is distinct from target_email then
    raise exception 'La cuenta ha cambiado. Actualiza la lista y comprueba el correo.';
  end if;
  if exists(select 1 from public.admin_users a where a.user_id=p_id) then
    raise exception 'Las cuentas administradoras están protegidas.';
  end if;
  if exists(select 1 from public.order_admin_notes n where n.admin_id=p_id)
    or exists(select 1 from public.business_settings b where b.updated_by=p_id)
    or exists(select 1 from public.shipping_settings s where s.updated_by=p_id) then
    raise exception 'Esta cuenta conserva un historial de administración. No se puede eliminar.';
  end if;
  if exists(select 1 from storage.objects o where o.owner_id=p_id::text
      and (o.bucket_id<>'profile-media' or split_part(o.name,'/',1)<>p_id::text)) then
    raise exception 'Hay archivos vinculados fuera del perfil. Revisa su propiedad antes de eliminar la cuenta.';
  end if;
  select array_agg(o.name) into files from storage.objects o
    where o.bucket_id='profile-media' and split_part(o.name,'/',1)=p_id::text;
  if files is not null then
    insert into public.account_media_cleanup(account_id,requested_by,expires_at)
      values(p_id,auth.uid(),now()+interval '2 minutes')
      on conflict (account_id) do update set requested_by=excluded.requested_by, expires_at=excluded.expires_at;
    return files;
  end if;
  delete from auth.users where id=p_id;
  if not found then raise exception 'La cuenta ya no existe.'; end if;
  return array[]::text[];
end;
$$;

create or replace function public.admin_delete_order(p_id uuid,p_confirmation text)
returns boolean language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  actual_ref text;
begin
  if auth.uid() is null or public.is_admin() is not true then
    raise exception using errcode='42501', message='Se requieren permisos de administración.';
  end if;
  select reference into actual_ref from public.orders where id=p_id for update;
  if not found or actual_ref is distinct from p_confirmation then
    raise exception 'Comprueba la referencia y actualiza la lista de pedidos.';
  end if;
  perform 1 from public.inventory_reservations where order_id=p_id for update;
  if exists(select 1 from public.inventory_reservations where order_id=p_id and status='reserved') then
    raise exception 'Hay unidades reservadas. Libera las reservas desde Inventario antes de eliminar el pedido.';
  end if;
  perform 1 from public.order_notifications where order_id=p_id for update;
  if exists(select 1 from public.order_notifications where order_id=p_id and status='sending') then
    raise exception 'Hay un correo en curso. Espera a que termine el envío.';
  end if;
  delete from public.inventory_reservations where order_id=p_id and status in ('released','consumed');
  delete from public.orders where id=p_id;
  return found;
end;
$$;

revoke all on function public.admin_account_list(), public.admin_delete_customer(uuid,text),
  public.admin_delete_order(uuid,text), public.admin_media_cleanup_allowed(text) from public,anon,authenticated;
grant execute on function public.admin_account_list(), public.admin_delete_customer(uuid,text),
  public.admin_delete_order(uuid,text), public.admin_media_cleanup_allowed(text) to authenticated;
