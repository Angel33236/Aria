create sequence if not exists public.order_reference_seq;

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  idempotency_key uuid not null unique,
  email_token_hash text not null,
  user_id uuid references auth.users(id) on delete set null,
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null,
  delivery_method text not null check (delivery_method in ('pickup', 'shipping')),
  shipping_address text not null default '',
  postal_code text not null default '',
  city text not null default '',
  province text not null default '',
  customer_notes text not null default '',
  estimated_total numeric(10, 2) not null default 0 check (estimated_total >= 0),
  final_total numeric(10, 2) check (final_total is null or final_total >= 0),
  shipping_cost numeric(10, 2) not null default 0 check (shipping_cost >= 0),
  status text not null default 'pending_review'
    check (status in ('pending_review', 'contacting_customer', 'confirmed', 'preparing', 'ready_for_pickup', 'shipped', 'delivered', 'cancelled')),
  archived_at timestamptz,
  privacy_accepted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists orders_user_created_idx on public.orders (user_id, created_at desc);
create index if not exists orders_status_created_idx on public.orders (status, created_at desc);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id text references public.products(id) on delete set null,
  product_name text not null,
  product_image_url text not null default '',
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  quantity integer not null check (quantity between 1 and 99),
  line_total numeric(10, 2) not null check (line_total >= 0),
  fabric_id text references public.fabrics(id) on delete set null,
  fabric_name text not null default '',
  color text not null default '',
  personalization text not null default '',
  item_notes text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists order_items_order_idx on public.order_items (order_id);

create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  status text not null
    check (status in ('pending_review', 'contacting_customer', 'confirmed', 'preparing', 'ready_for_pickup', 'shipped', 'delivered', 'cancelled')),
  public_visible boolean not null default true,
  changed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists order_status_history_order_idx on public.order_status_history (order_id, created_at);

create table if not exists public.order_admin_notes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  admin_id uuid not null references auth.users(id) on delete restrict,
  note text not null check (length(note) between 1 and 4000),
  created_at timestamptz not null default now()
);

create table if not exists public.order_notifications (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  notification_type text not null,
  event_key text not null,
  recipient_email text not null,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  provider_message_id text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, notification_type, event_key)
);
create index if not exists order_notifications_order_idx on public.order_notifications (order_id, created_at desc);

create table if not exists public.order_email_attempts (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.order_notifications(id) on delete cascade,
  status text not null check (status in ('sending', 'sent', 'failed')),
  provider_message_id text,
  error_message text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists order_email_attempts_notification_idx on public.order_email_attempts (notification_id, created_at desc);

create table if not exists public.order_rate_limits (
  email_hash text primary key,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0)
);

alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.order_admin_notes enable row level security;
alter table public.order_notifications enable row level security;
alter table public.order_email_attempts enable row level security;
alter table public.order_rate_limits enable row level security;

revoke all on table public.orders, public.order_items, public.order_status_history,
  public.order_admin_notes, public.order_notifications, public.order_email_attempts,
  public.order_rate_limits from public, anon, authenticated;

drop policy if exists "Customers and admins can read orders" on public.orders;
create policy "Customers and admins can read orders" on public.orders
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

drop policy if exists "Customers and admins can read order items" on public.order_items;
create policy "Customers and admins can read order items" on public.order_items
  for select to authenticated using (
    exists (
      select 1 from public.orders
      where orders.id = order_items.order_id
        and (orders.user_id = auth.uid() or public.is_admin())
    )
  );

drop policy if exists "Customers and admins can read public order history" on public.order_status_history;
create policy "Customers and admins can read public order history" on public.order_status_history
  for select to authenticated using (
    public.is_admin()
    or (public_visible and exists (
      select 1 from public.orders
      where orders.id = order_status_history.order_id and orders.user_id = auth.uid()
    ))
  );

drop policy if exists "Admins can read order notes" on public.order_admin_notes;
create policy "Admins can read order notes" on public.order_admin_notes
  for select to authenticated using (public.is_admin());

drop policy if exists "Admins can read order notifications" on public.order_notifications;
create policy "Admins can read order notifications" on public.order_notifications
  for select to authenticated using (public.is_admin());

drop policy if exists "Admins can read order email attempts" on public.order_email_attempts;
create policy "Admins can read order email attempts" on public.order_email_attempts
  for select to authenticated using (public.is_admin());

grant select on table public.orders, public.order_items, public.order_status_history,
  public.order_admin_notes, public.order_notifications, public.order_email_attempts to authenticated;

create or replace function public.submit_order(
  p_idempotency_key uuid,
  p_email_token text,
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_delivery_method text,
  p_shipping_address text,
  p_postal_code text,
  p_city text,
  p_province text,
  p_customer_notes text,
  p_items jsonb,
  p_privacy_accepted boolean,
  p_honeypot text
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text := lower(trim(coalesce(p_customer_email, '')));
  v_order_id uuid;
  v_reference text;
  v_attempt_count integer;
  v_item jsonb;
  v_product public.products%rowtype;
  v_fabric_name text;
  v_quantity integer;
  v_fabric_id text;
  v_color text;
  v_personalization text;
  v_item_notes text;
  v_total numeric(10, 2) := 0;
  v_admin_email text;
begin
  if p_idempotency_key is null or length(coalesce(p_email_token, '')) < 32 then
    raise exception using errcode = '22023', message = 'Solicitud incompleta.';
  end if;
  if nullif(trim(coalesce(p_honeypot, '')), '') is not null then
    raise exception using errcode = '22023', message = 'No se pudo validar la solicitud.';
  end if;
  if p_privacy_accepted is distinct from true then
    raise exception using errcode = '22023', message = 'Debes aceptar la política de privacidad.';
  end if;
  if length(trim(coalesce(p_customer_name, ''))) not between 2 and 120
    or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or length(v_email) > 254
    or length(trim(coalesce(p_customer_phone, ''))) not between 6 and 40 then
    raise exception using errcode = '22023', message = 'Revisa el nombre, correo y teléfono.';
  end if;
  if p_delivery_method is null or p_delivery_method not in ('pickup', 'shipping') then
    raise exception using errcode = '22023', message = 'Selecciona una forma de entrega.';
  end if;
  if p_delivery_method = 'shipping' and (
    length(trim(coalesce(p_shipping_address, ''))) < 5
    or length(trim(coalesce(p_postal_code, ''))) < 3
    or length(trim(coalesce(p_city, ''))) < 2
    or length(trim(coalesce(p_province, ''))) < 2
  ) then
    raise exception using errcode = '22023', message = 'Completa la dirección de envío.';
  end if;
  if length(coalesce(p_customer_notes, '')) > 2000
    or jsonb_typeof(p_items) is distinct from 'array'
    or jsonb_array_length(p_items) < 1
    or jsonb_array_length(p_items) > 8 then
    raise exception using errcode = '22023', message = 'Revisa los productos y las observaciones.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_idempotency_key::text));
  select id, reference into v_order_id, v_reference
  from public.orders
  where idempotency_key = p_idempotency_key;
  if found then
    if not exists (
      select 1 from public.orders
      where id = v_order_id and customer_email = v_email
        and user_id is not distinct from v_user_id
    ) then
      raise exception using errcode = '22023', message = 'La referencia de solicitud ya está en uso.';
    end if;
    return jsonb_build_object('id', v_order_id, 'reference', v_reference, 'created', false);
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

  v_reference := format(
    'ARIA-%s-%s',
    to_char(current_date, 'YYYY'),
    lpad(nextval('public.order_reference_seq')::text, 4, '0')
  );
  insert into public.orders (
    reference, idempotency_key, email_token_hash, user_id, customer_name,
    customer_email, customer_phone, delivery_method, shipping_address,
    postal_code, city, province, customer_notes, privacy_accepted_at
  ) values (
    v_reference, p_idempotency_key, md5(p_email_token), v_user_id,
    trim(p_customer_name), v_email, trim(p_customer_phone), p_delivery_method,
    case when p_delivery_method = 'shipping' then trim(coalesce(p_shipping_address, '')) else '' end,
    case when p_delivery_method = 'shipping' then trim(coalesce(p_postal_code, '')) else '' end,
    case when p_delivery_method = 'shipping' then trim(coalesce(p_city, '')) else '' end,
    case when p_delivery_method = 'shipping' then trim(coalesce(p_province, '')) else '' end,
    trim(coalesce(p_customer_notes, '')), now()
  ) returning id into v_order_id;

  for v_item in select value from jsonb_array_elements(p_items) as items(value) loop
    if coalesce(v_item->>'quantity', '') !~ '^[1-9][0-9]?$' then
      raise exception using errcode = '22023', message = 'La cantidad solicitada no es válida.';
    end if;
    v_quantity := (v_item->>'quantity')::integer;
    if v_quantity > 99 then
      raise exception using errcode = '22023', message = 'La cantidad máxima por producto es 99.';
    end if;

    select * into v_product
    from public.products
    where id = v_item->>'product_id' and published = true;
    if not found then
      raise exception using errcode = '22023', message = 'Uno de los productos ya no está disponible.';
    end if;

    v_fabric_id := nullif(trim(coalesce(v_item->>'fabric_id', '')), '');
    v_fabric_name := '';
    if v_fabric_id is not null then
      select name into v_fabric_name
      from public.fabrics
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

    insert into public.order_items (
      order_id, product_id, product_name, product_image_url, unit_price,
      quantity, line_total, fabric_id, fabric_name, color, personalization, item_notes
    ) values (
      v_order_id, v_product.id, v_product.name, v_product.image_url, v_product.price,
      v_quantity, v_product.price * v_quantity, v_fabric_id, coalesce(v_fabric_name, ''),
      v_color, v_personalization, v_item_notes
    );
    v_total := v_total + (v_product.price * v_quantity);
  end loop;

  update public.orders set estimated_total = v_total where id = v_order_id;
  insert into public.order_status_history (order_id, status, public_visible, changed_by)
  values (v_order_id, 'pending_review', true, v_user_id);

  select contact_email into v_admin_email from public.business_settings where id = 'main';
  insert into public.order_notifications (order_id, notification_type, event_key, recipient_email)
  values
    (v_order_id, 'admin_new_order', 'created', coalesce(nullif(v_admin_email, ''), 'aria.costuraa@gmail.com')),
    (v_order_id, 'customer_received', 'created', v_email);

  return jsonb_build_object(
    'id', v_order_id,
    'reference', v_reference,
    'created', true,
    'estimated_total', v_total,
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', product_name,
        'image_url', product_image_url,
        'unit_price', unit_price,
        'quantity', quantity,
        'line_total', line_total,
        'fabric_name', fabric_name,
        'color', color,
        'personalization', personalization,
        'notes', item_notes
      )), '[]'::jsonb)
      from public.order_items where order_id = v_order_id
    )
  );
end;
$$;

create or replace function public.claim_order_email(
  p_order_id uuid,
  p_email_token text,
  p_notification_type text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_notification public.order_notifications%rowtype;
  v_attempt_id uuid;
begin
  if p_notification_type not in ('admin_new_order', 'customer_received') then
    raise exception using errcode = '22023', message = 'Tipo de notificación no válido.';
  end if;
  select notifications.* into v_notification
  from public.order_notifications as notifications
  join public.orders as orders on orders.id = notifications.order_id
  where notifications.order_id = p_order_id
    and notifications.notification_type = p_notification_type
    and notifications.event_key = 'created'
    and orders.email_token_hash = md5(coalesce(p_email_token, ''))
  for update of notifications;
  if not found then
    raise exception using errcode = '42501', message = 'No se pudo autorizar el envío.';
  end if;
  if v_notification.status = 'sent'
    or (v_notification.status = 'sending' and v_notification.updated_at > now() - interval '10 minutes') then
    return null;
  end if;

  update public.order_notifications
  set status = 'sending', attempt_count = attempt_count + 1, updated_at = now(), last_error = null
  where id = v_notification.id;
  insert into public.order_email_attempts (notification_id, status)
  values (v_notification.id, 'sending')
  returning id into v_attempt_id;
  return v_attempt_id;
end;
$$;

create or replace function public.finish_order_email(
  p_attempt_id uuid,
  p_email_token text,
  p_status text,
  p_error text,
  p_provider_message_id text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_notification_id uuid;
begin
  if p_status is null or p_status not in ('sent', 'failed') then
    raise exception using errcode = '22023', message = 'Estado de correo no válido.';
  end if;
  select attempts.notification_id into v_notification_id
  from public.order_email_attempts as attempts
  join public.order_notifications as notifications on notifications.id = attempts.notification_id
  join public.orders as orders on orders.id = notifications.order_id
  where attempts.id = p_attempt_id
    and orders.email_token_hash = md5(coalesce(p_email_token, ''));
  if not found then
    raise exception using errcode = '42501', message = 'No se pudo autorizar el registro del correo.';
  end if;

  update public.order_email_attempts
  set status = p_status, error_message = left(coalesce(p_error, ''), 1000),
      provider_message_id = left(coalesce(p_provider_message_id, ''), 250), completed_at = now()
  where id = p_attempt_id;
  update public.order_notifications
  set status = p_status, last_error = nullif(left(coalesce(p_error, ''), 1000), ''),
      provider_message_id = nullif(left(coalesce(p_provider_message_id, ''), 250), ''), updated_at = now()
  where id = v_notification_id;
end;
$$;

create or replace function public.admin_update_order(
  p_order_id uuid,
  p_status text,
  p_final_total numeric,
  p_shipping_cost numeric,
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
  v_event_key text;
  v_notification_id uuid;
  v_now timestamptz := now();
begin
  if not public.is_admin() then
    raise exception using errcode = '42501', message = 'Se requieren permisos de administración.';
  end if;
  if p_status is null
    or p_status not in ('pending_review', 'contacting_customer', 'confirmed', 'preparing', 'ready_for_pickup', 'shipped', 'delivered', 'cancelled')
    or (p_final_total is not null and p_final_total < 0)
    or coalesce(p_shipping_cost, 0) < 0
    or length(coalesce(p_note, '')) > 4000 then
    raise exception using errcode = '22023', message = 'Revisa el estado, los importes y la nota.';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'No se encontró la solicitud.';
  end if;

  v_changed_status := v_order.status <> p_status;
  v_changed_price := v_order.final_total is distinct from p_final_total
    or v_order.shipping_cost is distinct from coalesce(p_shipping_cost, 0);
  update public.orders
  set status = p_status,
      final_total = p_final_total,
      shipping_cost = coalesce(p_shipping_cost, 0),
      updated_at = v_now
  where id = p_order_id;

  if v_changed_status then
    insert into public.order_status_history (order_id, status, public_visible, changed_by)
    values (p_order_id, p_status, true, auth.uid());
    v_notification_type := case p_status
      when 'confirmed' then 'order_confirmed'
      when 'ready_for_pickup' then 'ready_for_pickup'
      when 'shipped' then 'order_shipped'
      when 'cancelled' then 'order_cancelled'
      else null
    end;
    if v_notification_type is not null then
      v_event_key := 'status:' || p_status || ':' || gen_random_uuid()::text;
      insert into public.order_notifications (order_id, notification_type, event_key, recipient_email)
      values (p_order_id, v_notification_type, v_event_key, v_order.customer_email)
      returning id into v_notification_id;
      v_notification_ids := array_append(v_notification_ids, v_notification_id);
    end if;
  end if;

  if v_changed_price and p_final_total is not null then
    v_event_key := 'price:' || gen_random_uuid()::text;
    insert into public.order_notifications (order_id, notification_type, event_key, recipient_email)
    values (p_order_id, 'price_changed', v_event_key, v_order.customer_email)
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

create or replace function public.admin_archive_order(p_order_id uuid, p_archived boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception using errcode = '42501', message = 'Se requieren permisos de administración.';
  end if;
  update public.orders
  set archived_at = case when p_archived then now() else null end, updated_at = now()
  where id = p_order_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'No se encontró la solicitud.';
  end if;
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
  select * into v_notification from public.order_notifications where id = p_notification_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'No se encontró la notificación.';
  end if;
  if v_notification.status = 'sending' and v_notification.updated_at > now() - interval '10 minutes' then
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

create or replace function public.admin_finish_order_email(
  p_attempt_id uuid,
  p_status text,
  p_error text,
  p_provider_message_id text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_notification_id uuid;
begin
  if p_status is null or p_status not in ('sent', 'failed') then
    raise exception using errcode = '22023', message = 'Estado de correo no válido.';
  end if;
  if not public.is_admin() then
    raise exception using errcode = '42501', message = 'Se requieren permisos de administración.';
  end if;
  select notification_id into v_notification_id
  from public.order_email_attempts where id = p_attempt_id;
  if not found then
    raise exception using errcode = 'P0002', message = 'No se encontró el intento de correo.';
  end if;
  update public.order_email_attempts
  set status = p_status, error_message = left(coalesce(p_error, ''), 1000),
      provider_message_id = left(coalesce(p_provider_message_id, ''), 250), completed_at = now()
  where id = p_attempt_id;
  update public.order_notifications
  set status = p_status, last_error = nullif(left(coalesce(p_error, ''), 1000), ''),
      provider_message_id = nullif(left(coalesce(p_provider_message_id, ''), 250), ''), updated_at = now()
  where id = v_notification_id;
end;
$$;

revoke all on function public.submit_order(uuid, text, text, text, text, text, text, text, text, text, text, jsonb, boolean, text) from public;
grant execute on function public.submit_order(uuid, text, text, text, text, text, text, text, text, text, text, jsonb, boolean, text) to anon, authenticated;
revoke all on function public.claim_order_email(uuid, text, text) from public;
grant execute on function public.claim_order_email(uuid, text, text) to anon, authenticated;
revoke all on function public.finish_order_email(uuid, text, text, text, text) from public;
grant execute on function public.finish_order_email(uuid, text, text, text, text) to anon, authenticated;
revoke all on function public.admin_update_order(uuid, text, numeric, numeric, text) from public;
grant execute on function public.admin_update_order(uuid, text, numeric, numeric, text) to authenticated;
revoke all on function public.admin_archive_order(uuid, boolean) from public;
grant execute on function public.admin_archive_order(uuid, boolean) to authenticated;
revoke all on function public.admin_claim_order_email(uuid) from public;
grant execute on function public.admin_claim_order_email(uuid) to authenticated;
revoke all on function public.admin_finish_order_email(uuid, text, text, text) from public;
grant execute on function public.admin_finish_order_email(uuid, text, text, text) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
    ) then
    execute 'alter publication supabase_realtime add table public.orders';
  end if;
end $$;;
