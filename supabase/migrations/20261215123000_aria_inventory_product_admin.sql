alter table public.products
  add column if not exists promotional_price numeric(10, 2),
  add column if not exists gallery_urls text[] not null default '{}',
  add column if not exists short_description text not null default '',
  add column if not exists long_description text not null default '',
  add column if not exists preparation_time text not null default '',
  add column if not exists featured boolean not null default false,
  add column if not exists archived_at timestamptz;

alter table public.products
  drop constraint if exists products_promotional_price_check,
  add constraint products_promotional_price_check
    check (promotional_price is null or (promotional_price >= 0 and promotional_price <= price)),
  drop constraint if exists products_gallery_urls_check,
  add constraint products_gallery_urls_check
    check (cardinality(gallery_urls) <= 9),
  drop constraint if exists products_preparation_time_check,
  add constraint products_preparation_time_check
    check (length(preparation_time) <= 120);

create index if not exists products_public_sort_idx
  on public.products (sort_order, name)
  where published and available and archived_at is null;

create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  product_id text references public.products(id) on delete restrict,
  sku text unique,
  name text not null check (length(trim(name)) between 1 and 150),
  category text not null default '',
  unit text not null default 'unidad',
  quantity_on_hand numeric(12, 2) not null default 0 check (quantity_on_hand >= 0),
  quantity_reserved numeric(12, 2) not null default 0 check (quantity_reserved >= 0 and quantity_reserved <= quantity_on_hand),
  low_stock_threshold numeric(12, 2) not null default 0 check (low_stock_threshold >= 0),
  unit_cost numeric(12, 2) not null default 0 check (unit_cost >= 0),
  supplier text not null default '',
  storage_location text not null default '',
  notes text not null default '',
  image_path text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (length(coalesce(sku, '')) <= 100),
  check (length(category) <= 100 and length(unit) between 1 and 40),
  check (length(supplier) <= 200 and length(storage_location) <= 200 and length(notes) <= 4000)
);

create index if not exists inventory_items_active_name_idx
  on public.inventory_items (active, name);

create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  inventory_item_id uuid not null references public.inventory_items(id) on delete restrict,
  order_id uuid references public.orders(id) on delete set null,
  movement_type text not null
    check (movement_type in ('opening', 'adjustment', 'reserved', 'released', 'consumed')),
  quantity numeric(12, 2) not null check (quantity > 0),
  quantity_delta numeric(12, 2) not null,
  note text not null default '' check (length(note) <= 1000),
  changed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists inventory_movements_item_created_idx
  on public.inventory_movements (inventory_item_id, created_at desc);
create index if not exists inventory_movements_order_idx
  on public.inventory_movements (order_id, created_at desc);

create table if not exists public.inventory_reservations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete restrict,
  inventory_item_id uuid not null references public.inventory_items(id) on delete restrict,
  quantity numeric(12, 2) not null check (quantity > 0),
  status text not null default 'reserved'
    check (status in ('reserved', 'released', 'consumed')),
  note text not null default '' check (length(note) <= 1000),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists inventory_reservations_order_idx
  on public.inventory_reservations (order_id, created_at desc);
create index if not exists inventory_reservations_item_status_idx
  on public.inventory_reservations (inventory_item_id, status);

alter table public.inventory_items enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.inventory_reservations enable row level security;

revoke all on table public.inventory_items, public.inventory_movements,
  public.inventory_reservations from public, anon, authenticated;
grant select on table public.inventory_items, public.inventory_movements,
  public.inventory_reservations to authenticated;

drop policy if exists "Admins can read inventory items" on public.inventory_items;
create policy "Admins can read inventory items" on public.inventory_items
  for select to authenticated using (public.is_admin());
drop policy if exists "Admins can read inventory movements" on public.inventory_movements;
create policy "Admins can read inventory movements" on public.inventory_movements
  for select to authenticated using (public.is_admin());
drop policy if exists "Admins can read inventory reservations" on public.inventory_reservations;
create policy "Admins can read inventory reservations" on public.inventory_reservations
  for select to authenticated using (public.is_admin());

insert into storage.buckets (id, name, public)
values ('inventory-private', 'inventory-private', false)
on conflict (id) do nothing;

drop policy if exists "Admins can read private inventory media" on storage.objects;
drop policy if exists "Admins can upload private inventory media" on storage.objects;
drop policy if exists "Admins can update private inventory media" on storage.objects;
drop policy if exists "Admins can delete private inventory media" on storage.objects;
create policy "Admins can read private inventory media"
  on storage.objects for select to authenticated
  using (bucket_id = 'inventory-private' and public.is_admin());
create policy "Admins can upload private inventory media"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'inventory-private' and public.is_admin());
create policy "Admins can update private inventory media"
  on storage.objects for update to authenticated
  using (bucket_id = 'inventory-private' and public.is_admin())
  with check (bucket_id = 'inventory-private' and public.is_admin());
create policy "Admins can delete private inventory media"
  on storage.objects for delete to authenticated
  using (bucket_id = 'inventory-private' and public.is_admin());

create or replace function public.admin_save_inventory_item(
  p_item_id uuid,
  p_product_id text,
  p_sku text,
  p_name text,
  p_category text,
  p_unit text,
  p_initial_quantity numeric,
  p_low_stock_threshold numeric,
  p_unit_cost numeric,
  p_supplier text,
  p_storage_location text,
  p_notes text,
  p_image_path text,
  p_active boolean
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_item_id uuid;
  v_initial_quantity numeric(12, 2) := coalesce(p_initial_quantity, 0);
begin
  if not public.is_admin() then
    raise exception using errcode = '42501', message = 'Se requieren permisos de administración.';
  end if;
  if p_name is null or length(trim(p_name)) not between 1 and 150
    or length(coalesce(p_sku, '')) > 100 or length(coalesce(p_category, '')) > 100
    or length(coalesce(p_unit, '')) not between 1 and 40
    or v_initial_quantity < 0 or coalesce(p_low_stock_threshold, 0) < 0
    or coalesce(p_unit_cost, 0) < 0 or length(coalesce(p_supplier, '')) > 200
    or length(coalesce(p_storage_location, '')) > 200 or length(coalesce(p_notes, '')) > 4000
    or length(coalesce(p_image_path, '')) > 500 then
    raise exception using errcode = '22023', message = 'Revisa los datos del artículo de inventario.';
  end if;
  if p_product_id is not null and not exists (select 1 from public.products where id = p_product_id) then
    raise exception using errcode = '22023', message = 'El producto relacionado ya no existe.';
  end if;

  if p_item_id is null then
    insert into public.inventory_items (
      product_id, sku, name, category, unit, quantity_on_hand,
      low_stock_threshold, unit_cost, supplier, storage_location, notes, image_path, active
    ) values (
      p_product_id, nullif(trim(coalesce(p_sku, '')), ''), trim(p_name), trim(coalesce(p_category, '')),
      trim(p_unit), v_initial_quantity, coalesce(p_low_stock_threshold, 0), coalesce(p_unit_cost, 0),
      trim(coalesce(p_supplier, '')), trim(coalesce(p_storage_location, '')), trim(coalesce(p_notes, '')),
      trim(coalesce(p_image_path, '')), coalesce(p_active, true)
    ) returning id into v_item_id;
    if v_initial_quantity > 0 then
      insert into public.inventory_movements (
        inventory_item_id, movement_type, quantity, quantity_delta, note, changed_by
      ) values (v_item_id, 'opening', v_initial_quantity, v_initial_quantity, 'Stock inicial', auth.uid());
    end if;
  else
    if v_initial_quantity <> 0 then
      raise exception using errcode = '22023', message = 'El stock existente solo puede cambiarse mediante un ajuste auditado.';
    end if;
    update public.inventory_items
    set product_id = p_product_id, sku = nullif(trim(coalesce(p_sku, '')), ''), name = trim(p_name),
        category = trim(coalesce(p_category, '')), unit = trim(p_unit),
        low_stock_threshold = coalesce(p_low_stock_threshold, 0), unit_cost = coalesce(p_unit_cost, 0),
        supplier = trim(coalesce(p_supplier, '')), storage_location = trim(coalesce(p_storage_location, '')),
        notes = trim(coalesce(p_notes, '')), image_path = trim(coalesce(p_image_path, '')),
        active = coalesce(p_active, true), updated_at = now()
    where id = p_item_id
    returning id into v_item_id;
    if not found then
      raise exception using errcode = 'P0002', message = 'No se encontró el artículo de inventario.';
    end if;
  end if;
  return v_item_id;
end;
$$;

create or replace function public.admin_adjust_inventory_stock(
  p_item_id uuid,
  p_quantity_delta numeric,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_item public.inventory_items%rowtype;
  v_delta numeric(12, 2) := p_quantity_delta;
begin
  if not public.is_admin() then
    raise exception using errcode = '42501', message = 'Se requieren permisos de administración.';
  end if;
  if v_delta is null or v_delta = 0 or length(coalesce(p_note, '')) > 1000 then
    raise exception using errcode = '22023', message = 'Indica un ajuste distinto de cero y una nota válida.';
  end if;
  select * into v_item from public.inventory_items where id = p_item_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'No se encontró el artículo de inventario.';
  end if;
  if v_item.quantity_on_hand + v_delta < v_item.quantity_reserved then
    raise exception using errcode = '22023', message = 'El ajuste no puede dejar el stock por debajo de las unidades reservadas.';
  end if;
  update public.inventory_items
  set quantity_on_hand = quantity_on_hand + v_delta, updated_at = now()
  where id = p_item_id;
  insert into public.inventory_movements (
    inventory_item_id, movement_type, quantity, quantity_delta, note, changed_by
  ) values (p_item_id, 'adjustment', abs(v_delta), v_delta, trim(coalesce(p_note, '')), auth.uid());
end;
$$;

create or replace function public.admin_reserve_inventory_for_order(
  p_order_id uuid,
  p_item_id uuid,
  p_quantity numeric,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_item public.inventory_items%rowtype;
  v_reservation_id uuid;
  v_quantity numeric(12, 2) := p_quantity;
begin
  if not public.is_admin() then
    raise exception using errcode = '42501', message = 'Se requieren permisos de administración.';
  end if;
  if v_quantity is null or v_quantity <= 0 or length(coalesce(p_note, '')) > 1000 then
    raise exception using errcode = '22023', message = 'Indica una cantidad positiva y una nota válida.';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'No se encontró el pedido.';
  end if;
  if v_order.status in ('cancelled', 'delivered') then
    raise exception using errcode = '22023', message = 'No se puede reservar inventario para un pedido cerrado.';
  end if;
  select * into v_item from public.inventory_items where id = p_item_id and active for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'No se encontró un artículo de inventario activo.';
  end if;
  if v_item.quantity_on_hand - v_item.quantity_reserved < v_quantity then
    raise exception using errcode = '22023', message = 'No hay unidades suficientes disponibles para reservar.';
  end if;
  insert into public.inventory_reservations (
    order_id, inventory_item_id, quantity, note, created_by
  ) values (p_order_id, p_item_id, v_quantity, trim(coalesce(p_note, '')), auth.uid())
  returning id into v_reservation_id;
  update public.inventory_items
  set quantity_reserved = quantity_reserved + v_quantity, updated_at = now()
  where id = p_item_id;
  insert into public.inventory_movements (
    inventory_item_id, order_id, movement_type, quantity, quantity_delta, note, changed_by
  ) values (p_item_id, p_order_id, 'reserved', v_quantity, 0, trim(coalesce(p_note, '')), auth.uid());
  return v_reservation_id;
end;
$$;

create or replace function public.admin_release_inventory_reservation(p_reservation_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_reservation public.inventory_reservations%rowtype;
begin
  if not public.is_admin() then
    raise exception using errcode = '42501', message = 'Se requieren permisos de administración.';
  end if;
  select * into v_reservation from public.inventory_reservations where id = p_reservation_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'No se encontró la reserva.';
  end if;
  if v_reservation.status <> 'reserved' then
    return;
  end if;
  update public.inventory_items
  set quantity_reserved = quantity_reserved - v_reservation.quantity, updated_at = now()
  where id = v_reservation.inventory_item_id;
  update public.inventory_reservations
  set status = 'released', updated_at = now()
  where id = p_reservation_id;
  insert into public.inventory_movements (
    inventory_item_id, order_id, movement_type, quantity, quantity_delta, note, changed_by
  ) values (
    v_reservation.inventory_item_id, v_reservation.order_id, 'released', v_reservation.quantity, 0,
    v_reservation.note, auth.uid()
  );
end;
$$;

create or replace function public.admin_import_inventory_items(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_row jsonb;
  v_item_id uuid;
  v_existing public.inventory_items%rowtype;
  v_target_quantity numeric(12, 2);
  v_count integer := 0;
begin
  if not public.is_admin() then
    raise exception using errcode = '42501', message = 'Se requieren permisos de administración.';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception using errcode = '22023', message = 'El CSV debe contener como máximo 500 artículos.';
  end if;
  for v_row in select value from jsonb_array_elements(p_rows) as rows(value) loop
    v_target_quantity := coalesce(nullif(v_row->>'quantity_on_hand', '')::numeric, 0);
    if v_target_quantity < 0 then
      raise exception using errcode = '22023', message = 'El stock del CSV no puede ser negativo.';
    end if;
    v_item_id := null;
    if nullif(trim(coalesce(v_row->>'sku', '')), '') is not null then
      select * into v_existing from public.inventory_items
      where sku = trim(v_row->>'sku') for update;
      if found then v_item_id := v_existing.id; end if;
    end if;
    v_item_id := public.admin_save_inventory_item(
      v_item_id,
      nullif(v_row->>'product_id', ''),
      v_row->>'sku',
      v_row->>'name',
      coalesce(v_row->>'category', ''),
      coalesce(v_row->>'unit', 'unidad'),
      case when v_item_id is null then v_target_quantity else 0 end,
      coalesce(nullif(v_row->>'low_stock_threshold', '')::numeric, 0),
      coalesce(nullif(v_row->>'unit_cost', '')::numeric, 0),
      coalesce(v_row->>'supplier', ''),
      coalesce(v_row->>'storage_location', ''),
      coalesce(v_row->>'notes', ''),
      coalesce(v_row->>'image_path', ''),
      coalesce((v_row->>'active')::boolean, true)
    );
    if v_existing.id is not null and v_item_id = v_existing.id
      and v_target_quantity <> v_existing.quantity_on_hand then
      perform public.admin_adjust_inventory_stock(
        v_item_id, v_target_quantity - v_existing.quantity_on_hand, 'Ajuste por importación CSV'
      );
    end if;
    v_existing.id := null;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create or replace function public.admin_delete_product_if_unused(p_product_id text)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception using errcode = '42501', message = 'Se requieren permisos de administración.';
  end if;
  perform 1 from public.products where id = p_product_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'No se encontró el producto.';
  end if;
  if exists (select 1 from public.order_items where product_id = p_product_id)
    or exists (select 1 from public.inventory_items where product_id = p_product_id) then
    raise exception using errcode = '23503', message = 'El producto tiene historial de pedidos o inventario; archívalo para conservar sus referencias.';
  end if;
  delete from public.products where id = p_product_id;
end;
$$;

create or replace function public.apply_product_promotional_price()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_product public.products%rowtype;
  v_customization_surcharge numeric(10, 2);
begin
  select * into v_product from public.products where id = new.product_id;
  if not found then return new; end if;
  v_customization_surcharge := greatest(0, new.unit_price - v_product.price);
  new.unit_price := coalesce(v_product.promotional_price, v_product.price) + v_customization_surcharge;
  new.line_total := new.unit_price * new.quantity;
  return new;
end;
$$;

drop trigger if exists zzz_apply_product_promotional_price on public.order_items;
create trigger zzz_apply_product_promotional_price
  before insert on public.order_items
  for each row execute function public.apply_product_promotional_price();

create or replace function public.process_inventory_order_status()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_reservation public.inventory_reservations%rowtype;
begin
  if new.status = old.status then return new; end if;

  if new.status = 'preparing' then
    insert into public.order_notifications (order_id, notification_type, event_key, recipient_email)
    values (new.id, 'order_preparing', 'status:preparing', new.customer_email)
    on conflict (order_id, notification_type, event_key) do nothing;
  end if;

  if new.status not in ('cancelled', 'delivered') then return new; end if;
  for v_reservation in
    select * from public.inventory_reservations
    where order_id = new.id and status = 'reserved'
    order by inventory_item_id, id
    for update
  loop
    if new.status = 'cancelled' then
      update public.inventory_items
      set quantity_reserved = quantity_reserved - v_reservation.quantity, updated_at = now()
      where id = v_reservation.inventory_item_id;
      update public.inventory_reservations
      set status = 'released', updated_at = now()
      where id = v_reservation.id;
      insert into public.inventory_movements (
        inventory_item_id, order_id, movement_type, quantity, quantity_delta, note, changed_by
      ) values (
        v_reservation.inventory_item_id, new.id, 'released', v_reservation.quantity, 0,
        'Liberación automática al cancelar el pedido', auth.uid()
      );
    else
      update public.inventory_items
      set quantity_on_hand = quantity_on_hand - v_reservation.quantity,
          quantity_reserved = quantity_reserved - v_reservation.quantity,
          updated_at = now()
      where id = v_reservation.inventory_item_id
        and quantity_on_hand >= v_reservation.quantity
        and quantity_reserved >= v_reservation.quantity;
      if not found then
        raise exception using errcode = '23514', message = 'No se pudo consumir una reserva de inventario al cerrar el pedido.';
      end if;
      update public.inventory_reservations
      set status = 'consumed', updated_at = now()
      where id = v_reservation.id;
      insert into public.inventory_movements (
        inventory_item_id, order_id, movement_type, quantity, quantity_delta, note, changed_by
      ) values (
        v_reservation.inventory_item_id, new.id, 'consumed', v_reservation.quantity, -v_reservation.quantity,
        'Consumo automático al entregar el pedido', auth.uid()
      );
    end if;
  end loop;
  return new;
end;
$$;

create or replace function public.admin_claim_order_email(p_notification_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_notification public.order_notifications%rowtype;
  v_attempt_id uuid;
begin
  if not public.is_admin() then
    raise exception using errcode = '42501', message = 'Se requieren permisos de administración.';
  end if;
  select * into v_notification
  from public.order_notifications
  where id = p_notification_id
  for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'No se encontró la notificación.';
  end if;
  if v_notification.attempt_count >= 5
    or v_notification.status not in ('pending', 'failed', 'sending') then
    return null;
  end if;
  if v_notification.status = 'sending'
    and v_notification.updated_at > now() - interval '10 minutes' then
    return null;
  end if;

  update public.order_notifications
  set status = 'sending', attempt_count = attempt_count + 1, updated_at = now(), last_error = null
  where id = p_notification_id;
  insert into public.order_email_attempts (notification_id, status)
  values (p_notification_id, 'sending')
  returning id into v_attempt_id;
  return v_attempt_id;
end;
$$;

drop trigger if exists process_inventory_order_status on public.orders;
create trigger process_inventory_order_status
  after update of status on public.orders
  for each row execute function public.process_inventory_order_status();

revoke all on function public.admin_save_inventory_item(uuid, text, text, text, text, text, numeric, numeric, numeric, text, text, text, text, boolean) from public, anon;
grant execute on function public.admin_save_inventory_item(uuid, text, text, text, text, text, numeric, numeric, numeric, text, text, text, text, boolean) to authenticated;
revoke all on function public.admin_adjust_inventory_stock(uuid, numeric, text) from public, anon;
grant execute on function public.admin_adjust_inventory_stock(uuid, numeric, text) to authenticated;
revoke all on function public.admin_reserve_inventory_for_order(uuid, uuid, numeric, text) from public, anon;
grant execute on function public.admin_reserve_inventory_for_order(uuid, uuid, numeric, text) to authenticated;
revoke all on function public.admin_release_inventory_reservation(uuid) from public, anon;
grant execute on function public.admin_release_inventory_reservation(uuid) to authenticated;
revoke all on function public.admin_import_inventory_items(jsonb) from public, anon;
grant execute on function public.admin_import_inventory_items(jsonb) to authenticated;
revoke all on function public.admin_delete_product_if_unused(text) from public, anon;
grant execute on function public.admin_delete_product_if_unused(text) to authenticated;
revoke all on function public.admin_claim_order_email(uuid) from public, anon;
grant execute on function public.admin_claim_order_email(uuid) to authenticated;
revoke all on function public.apply_product_promotional_price() from public, anon, authenticated;
revoke all on function public.process_inventory_order_status() from public, anon, authenticated;

notify pgrst, 'reload schema';
