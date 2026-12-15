create table if not exists public.user_carts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  updated_at timestamptz not null default now()
);

alter table public.user_carts enable row level security;
revoke all on table public.user_carts from public, anon, authenticated;
grant select, insert, update, delete on table public.user_carts to authenticated;
drop policy if exists "Users manage their own cart" on public.user_carts;
create policy "Users manage their own cart" on public.user_carts
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create table if not exists public.user_cart_merges (
  user_id uuid not null references auth.users(id) on delete cascade,
  guest_cart_id uuid not null,
  merged_at timestamptz not null default now(),
  primary key (user_id, guest_cart_id)
);
alter table public.user_cart_merges enable row level security;
revoke all on table public.user_cart_merges from public, anon, authenticated;

create or replace function public.merge_own_cart(p_guest_cart_id uuid, p_guest_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_items jsonb := '[]'::jsonb;
  v_item jsonb;
  v_existing jsonb;
  v_position bigint;
  v_quantity integer;
begin
  if v_user_id is null or p_guest_cart_id is null then
    raise exception using errcode = '42501', message = 'Inicia sesión para combinar el carrito.';
  end if;
  if jsonb_typeof(p_guest_items) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'El carrito local no es válido.';
  end if;
  if jsonb_array_length(p_guest_items) > 50 then
    raise exception using errcode = '22023', message = 'El carrito local no es válido.';
  end if;
  perform pg_advisory_xact_lock(hashtext(v_user_id::text));
  if exists (
    select 1 from public.user_cart_merges
    where user_id = v_user_id and guest_cart_id = p_guest_cart_id
  ) then
    select items into v_items from public.user_carts where user_id = v_user_id;
    return coalesce(v_items, '[]'::jsonb);
  end if;
  select items into v_items from public.user_carts where user_id = v_user_id for update;
  if not found then
    v_items := '[]'::jsonb;
    insert into public.user_carts (user_id, items) values (v_user_id, v_items);
  end if;

  for v_item in select value from jsonb_array_elements(p_guest_items) as guest(value) loop
    if jsonb_typeof(v_item) is distinct from 'object'
      or coalesce(v_item->>'productId', '') = ''
      or coalesce(v_item->>'quantity', '') !~ '^[1-9][0-9]?$'
      or (v_item->>'quantity')::integer > 99 then
      raise exception using errcode = '22023', message = 'Uno de los productos del carrito no es válido.';
    end if;
    select value, ordinality into v_existing, v_position
    from jsonb_array_elements(v_items) with ordinality as current(value, ordinality)
    where current.value->>'productId' = v_item->>'productId'
      and lower(trim(coalesce(current.value->>'fabricId', ''))) = lower(trim(coalesce(v_item->>'fabricId', '')))
      and lower(trim(coalesce(current.value->>'color', ''))) = lower(trim(coalesce(v_item->>'color', '')))
      and lower(trim(coalesce(current.value->>'personalization', ''))) = lower(trim(coalesce(v_item->>'personalization', '')))
      and lower(trim(coalesce(current.value->>'notes', ''))) = lower(trim(coalesce(v_item->>'notes', '')))
    limit 1;
    if found then
      v_quantity := least(99, (v_existing->>'quantity')::integer + (v_item->>'quantity')::integer);
      select coalesce(jsonb_agg(
        case when ordinality = v_position
          then jsonb_set(value, '{quantity}', to_jsonb(v_quantity), false)
          else value
        end order by ordinality
      ), '[]'::jsonb) into v_items
      from jsonb_array_elements(v_items) with ordinality as current(value, ordinality);
    else
      v_items := v_items || jsonb_build_array(jsonb_build_object(
        'id', coalesce(v_item->>'id', gen_random_uuid()::text),
        'productId', v_item->>'productId',
        'quantity', (v_item->>'quantity')::integer,
        'fabricId', coalesce(v_item->>'fabricId', ''),
        'color', left(coalesce(v_item->>'color', ''), 100),
        'personalization', left(coalesce(v_item->>'personalization', ''), 500),
        'notes', left(coalesce(v_item->>'notes', ''), 1000)
      ));
    end if;
  end loop;

  insert into public.user_cart_merges (user_id, guest_cart_id) values (v_user_id, p_guest_cart_id);
  insert into public.user_carts (user_id, items, updated_at)
  values (v_user_id, v_items, now())
  on conflict (user_id) do update set items = excluded.items, updated_at = excluded.updated_at;
  return v_items;
end;
$$;

create table if not exists public.shipping_addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  recipient_name text not null,
  address_line1 text not null,
  address_line2 text not null default '',
  postal_code text not null,
  city text not null,
  province text not null default '',
  country text not null,
  delivery_instructions text not null default '',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shipping_addresses_recipient_name_check check (length(trim(recipient_name)) between 2 and 120),
  constraint shipping_addresses_line1_check check (length(trim(address_line1)) between 5 and 250),
  constraint shipping_addresses_postal_code_check check (length(trim(postal_code)) between 2 and 20),
  constraint shipping_addresses_city_check check (length(trim(city)) between 2 and 100),
  constraint shipping_addresses_country_check check (length(trim(country)) between 2 and 100)
);

create index if not exists shipping_addresses_user_updated_idx
  on public.shipping_addresses (user_id, updated_at desc);
create unique index if not exists shipping_addresses_one_default_per_user
  on public.shipping_addresses (user_id) where is_default;
alter table public.shipping_addresses enable row level security;
revoke all on table public.shipping_addresses from public, anon, authenticated;
grant select, insert, update, delete on table public.shipping_addresses to authenticated;
drop policy if exists "Users manage their own shipping addresses" on public.shipping_addresses;
create policy "Users manage their own shipping addresses" on public.shipping_addresses
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create table if not exists public.shipping_settings (
  id smallint primary key default 1 check (id = 1),
  default_fee numeric(10, 2) check (default_fee is null or default_fee >= 0),
  free_shipping_threshold numeric(10, 2) check (free_shipping_threshold is null or free_shipping_threshold >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
insert into public.shipping_settings (id) values (1) on conflict (id) do nothing;
alter table public.shipping_settings enable row level security;
revoke all on table public.shipping_settings from public, anon, authenticated;
grant select, insert, update, delete on table public.shipping_settings to authenticated;
drop policy if exists "Authenticated users can read shipping settings" on public.shipping_settings;
drop policy if exists "Admins manage shipping settings" on public.shipping_settings;
create policy "Authenticated users can read shipping settings" on public.shipping_settings
  for select to authenticated using (true);
create policy "Admins manage shipping settings" on public.shipping_settings
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create table if not exists public.shipping_zones (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  country text not null,
  province text not null default '',
  postal_prefixes text[] not null default '{}',
  fee numeric(10, 2) check (fee is null or fee >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shipping_zones_name_check check (length(trim(name)) between 2 and 100),
  constraint shipping_zones_country_check check (length(trim(country)) between 2 and 100),
  constraint shipping_zones_province_check check (length(trim(province)) <= 100),
  constraint shipping_zones_postal_prefixes_check check (cardinality(postal_prefixes) <= 100)
);

create index if not exists shipping_zones_country_idx
  on public.shipping_zones (lower(country), lower(province)) where is_active;
alter table public.shipping_zones enable row level security;
revoke all on table public.shipping_zones from public, anon, authenticated;
grant select, insert, update, delete on table public.shipping_zones to authenticated;
drop policy if exists "Authenticated users can read active shipping zones" on public.shipping_zones;
drop policy if exists "Admins manage shipping zones" on public.shipping_zones;
create policy "Authenticated users can read active shipping zones" on public.shipping_zones
  for select to authenticated
  using (is_active or public.is_admin());
create policy "Admins manage shipping zones" on public.shipping_zones
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

alter table public.orders
  add column if not exists checkout_method text not null default 'email',
  add column if not exists instagram_username text not null default '',
  add column if not exists shipping_address_line2 text not null default '',
  add column if not exists country text not null default '',
  add column if not exists delivery_instructions text not null default '',
  add column if not exists shipping_cost_confirmed boolean not null default false,
  add column if not exists shipping_zone_id uuid references public.shipping_zones(id) on delete set null,
  add column if not exists instagram_contact_confirmed_at timestamptz,
  add column if not exists shipping_carrier text not null default '',
  add column if not exists tracking_number text not null default '',
  add column if not exists tracking_url text not null default '';

alter table public.orders drop constraint if exists orders_checkout_method_check;
alter table public.orders add constraint orders_checkout_method_check
  check (checkout_method in ('email', 'instagram'));
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check
  check (status in ('pending_review', 'contacting_customer', 'confirmed', 'preparing', 'ready_for_pickup', 'ready_to_ship', 'shipped', 'delivered', 'cancelled'));
alter table public.order_status_history drop constraint if exists order_status_history_status_check;
alter table public.order_status_history add constraint order_status_history_status_check
  check (status in ('pending_review', 'contacting_customer', 'confirmed', 'preparing', 'ready_for_pickup', 'ready_to_ship', 'shipped', 'delivered', 'cancelled'));
create index if not exists orders_checkout_method_created_idx
  on public.orders (checkout_method, created_at desc);

create or replace function public.set_default_shipping_address(p_address_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.shipping_addresses
    where id = p_address_id and user_id = auth.uid()
  ) then
    raise exception using errcode = '42501', message = 'No se encontró esa dirección de envío.';
  end if;
  update public.shipping_addresses set is_default = false, updated_at = now()
  where user_id = auth.uid() and is_default;
  update public.shipping_addresses set is_default = true, updated_at = now()
  where id = p_address_id and user_id = auth.uid();
end;
$$;

create or replace function public.confirm_instagram_order_contact(p_order_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_confirmed_at timestamptz;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Debes iniciar sesión para confirmar el contacto.';
  end if;
  update public.orders
  set instagram_contact_confirmed_at = coalesce(instagram_contact_confirmed_at, now()),
      updated_at = now()
  where id = p_order_id and user_id = auth.uid() and checkout_method = 'instagram'
  returning instagram_contact_confirmed_at into v_confirmed_at;
  if not found then
    raise exception using errcode = 'P0002', message = 'No se encontró un pedido de Instagram para esta cuenta.';
  end if;
  return v_confirmed_at;
end;
$$;

create or replace function public.create_authenticated_order(
  p_idempotency_key uuid,
  p_email_token text,
  p_customer_name text,
  p_customer_phone text,
  p_address_line1 text,
  p_address_line2 text,
  p_postal_code text,
  p_city text,
  p_province text,
  p_country text,
  p_delivery_instructions text,
  p_customer_notes text,
  p_checkout_method text,
  p_instagram_username text,
  p_items jsonb,
  p_privacy_accepted boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_order_id uuid;
  v_reference text;
  v_attempt_count integer;
  v_item jsonb;
  v_product public.products%rowtype;
  v_fabric_id text;
  v_fabric_name text;
  v_quantity integer;
  v_color text;
  v_personalization text;
  v_item_notes text;
  v_subtotal numeric(10, 2) := 0;
  v_shipping_cost numeric(10, 2);
  v_shipping_cost_confirmed boolean := false;
  v_zone_id uuid;
  v_zone_fee numeric(10, 2);
  v_default_fee numeric(10, 2);
  v_free_threshold numeric(10, 2);
  v_snapshots jsonb := '[]'::jsonb;
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Inicia sesión para tramitar tu pedido.';
  end if;
  select lower(trim(email)) into v_email
  from auth.users
  where id = v_user_id and email_confirmed_at is not null;
  if v_email is null then
    raise exception using errcode = '42501', message = 'Confirma el correo de tu cuenta antes de tramitar el pedido.';
  end if;
  if p_idempotency_key is null or length(coalesce(p_email_token, '')) < 32 then
    raise exception using errcode = '22023', message = 'No se pudo validar la solicitud. Vuelve a intentarlo.';
  end if;
  if p_privacy_accepted is distinct from true then
    raise exception using errcode = '22023', message = 'Debes aceptar la política de privacidad.';
  end if;
  if length(trim(coalesce(p_customer_name, ''))) not between 2 and 120
    or length(trim(coalesce(p_customer_phone, ''))) not between 6 and 40
    or length(trim(coalesce(p_address_line1, ''))) not between 5 and 250
    or length(trim(coalesce(p_address_line2, ''))) > 120
    or length(trim(coalesce(p_postal_code, ''))) not between 2 and 20
    or length(trim(coalesce(p_city, ''))) not between 2 and 100
    or length(trim(coalesce(p_province, ''))) > 100
    or length(trim(coalesce(p_country, ''))) not between 2 and 100
    or length(coalesce(p_delivery_instructions, '')) > 1000
    or length(coalesce(p_customer_notes, '')) > 2000 then
    raise exception using errcode = '22023', message = 'Revisa tus datos de contacto y la dirección de envío.';
  end if;
  if p_checkout_method is null or p_checkout_method not in ('email', 'instagram') then
    raise exception using errcode = '22023', message = 'Selecciona correo electrónico o Instagram.';
  end if;
  if length(trim(coalesce(p_instagram_username, ''))) > 30
    or (nullif(trim(coalesce(p_instagram_username, '')), '') is not null
      and trim(p_instagram_username) !~ '^@?[A-Za-z0-9._]{1,30}$') then
    raise exception using errcode = '22023', message = 'El usuario de Instagram no es válido.';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'Revisa los productos del carrito.';
  end if;
  if jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception using errcode = '22023', message = 'El carrito debe contener entre 1 y 50 productos.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_idempotency_key::text));
  select id, reference into v_order_id, v_reference
  from public.orders where idempotency_key = p_idempotency_key for update;
  if found then
    if not exists (select 1 from public.orders where id = v_order_id and user_id = v_user_id and customer_email = v_email) then
      raise exception using errcode = '22023', message = 'La referencia de pedido ya está en uso.';
    end if;
    select jsonb_build_object(
      'id', o.id, 'reference', o.reference, 'created', false, 'email', o.customer_email,
      'customer_name', o.customer_name, 'customer_phone', o.customer_phone,
      'checkout_method', o.checkout_method, 'instagram_username', o.instagram_username,
      'address_line1', o.shipping_address, 'address_line2', o.shipping_address_line2,
      'postal_code', o.postal_code, 'city', o.city, 'province', o.province, 'country', o.country,
      'delivery_instructions', o.delivery_instructions, 'customer_notes', o.customer_notes,
      'subtotal', coalesce((select sum(i.line_total) from public.order_items i where i.order_id = o.id), 0),
      'estimated_total', o.estimated_total, 'shipping_cost', o.shipping_cost,
      'shipping_cost_confirmed', o.shipping_cost_confirmed, 'items', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'name', i.product_name, 'image_url', i.product_image_url, 'unit_price', i.unit_price,
          'quantity', i.quantity, 'line_total', i.line_total, 'fabric_name', i.fabric_name,
          'color', i.color, 'personalization', i.personalization, 'notes', i.item_notes
        ) order by i.created_at), '[]'::jsonb)
        from public.order_items i where i.order_id = o.id
      )
    ) into v_result
    from public.orders o where o.id = v_order_id;
    return v_result;
  end if;

  insert into public.order_rate_limits as current_limit (email_hash, window_started_at, request_count)
  values (md5(v_email), now(), 1)
  on conflict (email_hash) do update set
    window_started_at = case
      when current_limit.window_started_at < now() - interval '1 hour' then now()
      else current_limit.window_started_at
    end,
    request_count = case
      when current_limit.window_started_at < now() - interval '1 hour' then 1
      else current_limit.request_count + 1
    end
  returning request_count into v_attempt_count;
  if v_attempt_count > 5 then
    raise exception using errcode = 'P0001', message = 'Has enviado varias solicitudes. Inténtalo más tarde.';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) as items(value) loop
    if jsonb_typeof(v_item) is distinct from 'object'
      or coalesce(v_item->>'quantity', '') !~ '^[1-9][0-9]?$' then
      raise exception using errcode = '22023', message = 'Uno de los productos del carrito no es válido.';
    end if;
    v_quantity := (v_item->>'quantity')::integer;
    if v_quantity > 99 then
      raise exception using errcode = '22023', message = 'La cantidad máxima por producto es 99.';
    end if;
    select * into v_product
    from public.products
    where id = v_item->>'product_id' and published = true and available = true;
    if not found then
      raise exception using errcode = '22023', message = 'Uno de los productos ya no está disponible.';
    end if;
    v_fabric_id := nullif(trim(coalesce(v_item->>'fabric_id', '')), '');
    v_fabric_name := '';
    if v_fabric_id is not null then
      select name into v_fabric_name from public.fabrics
      where id = v_fabric_id and published = true;
      if not found then
        raise exception using errcode = '22023', message = 'Una de las telas seleccionadas ya no está disponible.';
      end if;
    end if;
    v_color := trim(coalesce(v_item->>'color', ''));
    v_personalization := trim(coalesce(v_item->>'personalization', ''));
    v_item_notes := trim(coalesce(v_item->>'notes', ''));
    if length(v_color) > 100 or length(v_personalization) > 500 or length(v_item_notes) > 1000 then
      raise exception using errcode = '22023', message = 'Una personalización supera la longitud permitida.';
    end if;
    v_snapshots := v_snapshots || jsonb_build_array(jsonb_build_object(
      'product_id', v_product.id, 'name', v_product.name, 'image_url', v_product.image_url,
      'unit_price', v_product.price, 'quantity', v_quantity, 'line_total', v_product.price * v_quantity,
      'fabric_id', v_fabric_id, 'fabric_name', coalesce(v_fabric_name, ''),
      'color', v_color, 'personalization', v_personalization, 'notes', v_item_notes
    ));
    v_subtotal := v_subtotal + (v_product.price * v_quantity);
  end loop;

  select id, fee into v_zone_id, v_zone_fee
  from public.shipping_zones
  where is_active
    and lower(trim(country)) = lower(trim(p_country))
    and (nullif(trim(province), '') is null or lower(trim(province)) = lower(trim(p_province)))
    and (
      cardinality(postal_prefixes) = 0
      or exists (
        select 1 from unnest(postal_prefixes) as prefixes(prefix)
        where upper(trim(p_postal_code)) like upper(prefix || '%')
      )
    )
  order by (nullif(trim(province), '') is not null) desc, (cardinality(postal_prefixes) > 0) desc
  limit 1;
  select default_fee, free_shipping_threshold into v_default_fee, v_free_threshold
  from public.shipping_settings where id = 1;
  if v_zone_id is not null then
    if v_free_threshold is not null and v_subtotal >= v_free_threshold then
      v_shipping_cost := 0;
      v_shipping_cost_confirmed := true;
    elsif v_zone_fee is not null then
      v_shipping_cost := v_zone_fee;
      v_shipping_cost_confirmed := true;
    elsif v_default_fee is not null then
      v_shipping_cost := v_default_fee;
      v_shipping_cost_confirmed := true;
    end if;
  elsif v_default_fee is not null then
    v_shipping_cost := v_default_fee;
    v_shipping_cost_confirmed := true;
  end if;

  v_reference := format(
    'ARIA-%s-%s', to_char(current_date, 'YYYY'),
    lpad(nextval('public.order_reference_seq')::text, 4, '0')
  );
  insert into public.orders (
    reference, idempotency_key, email_token_hash, user_id, customer_name,
    customer_email, customer_phone, delivery_method, shipping_address, postal_code,
    city, province, customer_notes, privacy_accepted_at, checkout_method,
    instagram_username, shipping_address_line2, country, delivery_instructions,
    shipping_zone_id, shipping_cost, shipping_cost_confirmed
  ) values (
    v_reference, p_idempotency_key, md5(p_email_token), v_user_id,
    trim(p_customer_name), v_email, trim(p_customer_phone), 'shipping',
    trim(p_address_line1), trim(p_postal_code), trim(p_city), trim(coalesce(p_province, '')),
    trim(coalesce(p_customer_notes, '')), now(), p_checkout_method,
    case when p_checkout_method = 'instagram' then trim(coalesce(p_instagram_username, '')) else '' end,
    trim(coalesce(p_address_line2, '')), trim(p_country),
    trim(coalesce(p_delivery_instructions, '')), v_zone_id,
    coalesce(v_shipping_cost, 0), v_shipping_cost_confirmed
  ) returning id into v_order_id;

  for v_item in select value from jsonb_array_elements(v_snapshots) as snapshots(value) loop
    insert into public.order_items (
      order_id, product_id, product_name, product_image_url, unit_price,
      quantity, line_total, fabric_id, fabric_name, color, personalization, item_notes
    ) values (
      v_order_id, v_item->>'product_id', v_item->>'name', v_item->>'image_url',
      (v_item->>'unit_price')::numeric, (v_item->>'quantity')::integer, (v_item->>'line_total')::numeric,
      nullif(v_item->>'fabric_id', ''), v_item->>'fabric_name', v_item->>'color',
      v_item->>'personalization', v_item->>'notes'
    );
  end loop;
  update public.orders
  set estimated_total = v_subtotal + case when v_shipping_cost_confirmed then coalesce(v_shipping_cost, 0) else 0 end
  where id = v_order_id;
  insert into public.order_status_history (order_id, status, public_visible, changed_by)
  values (v_order_id, 'pending_review', true, v_user_id);

  insert into public.order_notifications (order_id, notification_type, event_key, recipient_email)
  select v_order_id, notification_type, 'created', recipient_email
  from (
    select 'admin_new_order'::text as notification_type,
      coalesce(nullif(contact_email, ''), 'aria.costuraa@gmail.com') as recipient_email
    from public.business_settings where id = 'main'
    union all
    select 'customer_received', v_email
  ) as notifications;

  select jsonb_build_object(
    'id', o.id, 'reference', o.reference, 'created', true, 'email', o.customer_email,
    'customer_name', o.customer_name, 'customer_phone', o.customer_phone,
    'checkout_method', o.checkout_method, 'instagram_username', o.instagram_username,
    'address_line1', o.shipping_address, 'address_line2', o.shipping_address_line2,
    'postal_code', o.postal_code, 'city', o.city, 'province', o.province, 'country', o.country,
    'delivery_instructions', o.delivery_instructions, 'customer_notes', o.customer_notes,
    'subtotal', v_subtotal, 'estimated_total', o.estimated_total, 'shipping_cost', o.shipping_cost,
    'shipping_cost_confirmed', o.shipping_cost_confirmed, 'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', i.product_name, 'image_url', i.product_image_url, 'unit_price', i.unit_price,
        'quantity', i.quantity, 'line_total', i.line_total, 'fabric_name', i.fabric_name,
        'color', i.color, 'personalization', i.personalization, 'notes', i.item_notes
      ) order by i.created_at), '[]'::jsonb)
      from public.order_items i where i.order_id = o.id
    )
  ) into v_result
  from public.orders o where o.id = v_order_id;
  return v_result;
end;
$$;

create or replace function public.admin_update_order_checkout(
  p_order_id uuid,
  p_status text,
  p_final_total numeric,
  p_shipping_cost numeric,
  p_shipping_cost_confirmed boolean,
  p_shipping_carrier text,
  p_tracking_number text,
  p_tracking_url text,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_changed_status boolean;
  v_changed_price boolean;
  v_notification_ids uuid[] := '{}';
  v_notification_type text;
  v_notification_id uuid;
  v_now timestamptz := now();
begin
  if not public.is_admin() then
    raise exception using errcode = '42501', message = 'Se requieren permisos de administración.';
  end if;
  if p_status is null
    or p_status not in ('pending_review', 'contacting_customer', 'confirmed', 'preparing', 'ready_to_ship', 'shipped', 'delivered', 'cancelled')
    or (p_final_total is not null and p_final_total < 0)
    or coalesce(p_shipping_cost, 0) < 0
    or p_shipping_cost_confirmed is null
    or length(coalesce(p_shipping_carrier, '')) > 120
    or length(coalesce(p_tracking_number, '')) > 120
    or length(coalesce(p_tracking_url, '')) > 1000
    or length(coalesce(p_note, '')) > 4000 then
    raise exception using errcode = '22023', message = 'Revisa el estado, los importes, el seguimiento y la nota.';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'No se encontró el pedido.';
  end if;

  v_changed_status := v_order.status <> p_status;
  v_changed_price := v_order.final_total is distinct from p_final_total
    or v_order.shipping_cost is distinct from coalesce(p_shipping_cost, 0)
    or v_order.shipping_cost_confirmed is distinct from p_shipping_cost_confirmed;
  update public.orders
  set status = p_status,
      final_total = p_final_total,
      shipping_cost = coalesce(p_shipping_cost, 0),
      shipping_cost_confirmed = p_shipping_cost_confirmed,
      shipping_carrier = trim(coalesce(p_shipping_carrier, '')),
      tracking_number = trim(coalesce(p_tracking_number, '')),
      tracking_url = trim(coalesce(p_tracking_url, '')),
      updated_at = v_now
  where id = p_order_id;

  if v_changed_status then
    insert into public.order_status_history (order_id, status, public_visible, changed_by)
    values (p_order_id, p_status, true, auth.uid());
    v_notification_type := case p_status
      when 'confirmed' then 'order_confirmed'
      when 'shipped' then 'order_shipped'
      when 'delivered' then 'order_delivered'
      when 'cancelled' then 'order_cancelled'
      else null
    end;
    if v_notification_type is not null then
      insert into public.order_notifications (order_id, notification_type, event_key, recipient_email)
      values (p_order_id, v_notification_type, 'status:' || p_status || ':' || gen_random_uuid()::text, v_order.customer_email)
      returning id into v_notification_id;
      v_notification_ids := array_append(v_notification_ids, v_notification_id);
    end if;
  end if;

  if v_changed_price and p_final_total is not null then
    insert into public.order_notifications (order_id, notification_type, event_key, recipient_email)
    values (p_order_id, 'price_changed', 'price:' || gen_random_uuid()::text, v_order.customer_email)
    returning id into v_notification_id;
    v_notification_ids := array_append(v_notification_ids, v_notification_id);
  end if;
  if nullif(trim(coalesce(p_note, '')), '') is not null then
    insert into public.order_admin_notes (order_id, admin_id, note)
    values (p_order_id, auth.uid(), trim(p_note));
  end if;
  return jsonb_build_object('order_id', p_order_id, 'notification_ids', to_jsonb(v_notification_ids));
end;
$$;

revoke all on function public.submit_order(uuid, text, text, text, text, text, text, text, text, text, text, jsonb, boolean, text) from anon;
grant execute on function public.submit_order(uuid, text, text, text, text, text, text, text, text, text, text, jsonb, boolean, text) to authenticated;
revoke all on function public.merge_own_cart(uuid, jsonb) from public, anon;
grant execute on function public.merge_own_cart(uuid, jsonb) to authenticated;
revoke all on function public.set_default_shipping_address(uuid) from public, anon;
grant execute on function public.set_default_shipping_address(uuid) to authenticated;
revoke all on function public.confirm_instagram_order_contact(uuid) from public, anon;
grant execute on function public.confirm_instagram_order_contact(uuid) to authenticated;
revoke all on function public.create_authenticated_order(uuid, text, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, boolean) from public, anon;
grant execute on function public.create_authenticated_order(uuid, text, text, text, text, text, text, text, text, text, text, text, text, text, jsonb, boolean) to authenticated;
revoke all on function public.admin_update_order_checkout(uuid, text, numeric, numeric, boolean, text, text, text, text) from public, anon;
grant execute on function public.admin_update_order_checkout(uuid, text, numeric, numeric, boolean, text, text, text, text) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'user_carts'
    ) then
    execute 'alter publication supabase_realtime add table public.user_carts';
  end if;
end $$;
