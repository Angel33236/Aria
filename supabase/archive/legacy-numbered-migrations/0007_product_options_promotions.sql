alter table public.products
  add column if not exists fabric_mode text not null default 'all',
  add column if not exists customization_options jsonb not null default '[]'::jsonb;

alter table public.products
  drop constraint if exists products_fabric_mode_check,
  add constraint products_fabric_mode_check
    check (fabric_mode in ('all', 'selected', 'none')),
  drop constraint if exists products_customization_options_check,
  add constraint products_customization_options_check
    check (jsonb_typeof(customization_options) = 'array');

alter table public.fabrics
  add column if not exists availability_state text not null default 'available';

alter table public.fabrics
  drop constraint if exists fabrics_availability_state_check,
  add constraint fabrics_availability_state_check
    check (availability_state in ('available', 'out_of_stock', 'discontinued', 'hidden'));

create table if not exists public.product_fabrics (
  product_id text not null references public.products(id) on delete cascade,
  fabric_id text not null references public.fabrics(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key (product_id, fabric_id)
);
create index if not exists product_fabrics_fabric_idx on public.product_fabrics (fabric_id);

alter table public.product_fabrics enable row level security;
revoke all on table public.product_fabrics from public, anon, authenticated;
grant select on table public.product_fabrics to anon, authenticated;
grant insert, delete on table public.product_fabrics to authenticated;

drop policy if exists "Public can read product fabric compatibility" on public.product_fabrics;
create policy "Public can read product fabric compatibility"
  on public.product_fabrics for select
  using (
    exists (
      select 1 from public.products
      where products.id = product_fabrics.product_id
        and products.published = true
        and products.available = true
    )
    and exists (
      select 1 from public.fabrics
      where fabrics.id = product_fabrics.fabric_id
        and fabrics.published = true
        and fabrics.availability_state in ('available', 'out_of_stock')
    )
  );
drop policy if exists "Admins manage product fabric compatibility" on public.product_fabrics;
create policy "Admins manage product fabric compatibility"
  on public.product_fabrics for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

alter table public.creations
  add column if not exists show_about boolean not null default true,
  add column if not exists show_home boolean not null default false,
  add column if not exists featured boolean not null default false,
  add column if not exists placement text not null default 'card',
  add column if not exists starts_at timestamptz,
  add column if not exists ends_at timestamptz,
  add column if not exists button_text text not null default '',
  add column if not exists button_url text not null default '';

alter table public.creations
  drop constraint if exists creations_placement_check,
  add constraint creations_placement_check
    check (placement in ('none', 'banner', 'card', 'announcement')),
  drop constraint if exists creations_schedule_check,
  add constraint creations_schedule_check
    check (starts_at is null or ends_at is null or starts_at <= ends_at);
create index if not exists creations_home_schedule_idx
  on public.creations (sort_order, starts_at, ends_at)
  where published and show_home;

alter table public.order_items
  add column if not exists personalization_options jsonb not null default '[]'::jsonb;

alter table public.order_items
  drop constraint if exists order_items_personalization_options_check,
  add constraint order_items_personalization_options_check
    check (jsonb_typeof(personalization_options) = 'array');

create or replace function public.admin_set_product_fabrics(
  p_product_id text,
  p_fabric_ids text[]
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception using errcode = '42501', message = 'Se requieren permisos de administración.';
  end if;
  if p_product_id is null or p_fabric_ids is null or cardinality(p_fabric_ids) > 500 then
    raise exception using errcode = '22023', message = 'La selección de telas no es válida.';
  end if;
  if exists (
    select 1
    from unnest(p_fabric_ids) as selected(fabric_id)
    left join public.fabrics on fabrics.id = selected.fabric_id
    where fabrics.id is null
  ) then
    raise exception using errcode = '22023', message = 'Una de las telas seleccionadas ya no existe.';
  end if;
  delete from public.product_fabrics where product_id = p_product_id;
  insert into public.product_fabrics (product_id, fabric_id)
  select p_product_id, selected.fabric_id
  from (select distinct unnest(p_fabric_ids) as fabric_id) as selected;
end;
$$;

revoke all on function public.validate_order_item_configuration() from public, anon, authenticated;

revoke all on function public.admin_set_product_fabrics(text, text[]) from public, anon;
grant execute on function public.admin_set_product_fabrics(text, text[]) to authenticated;

create or replace function public.validate_order_item_configuration()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_product public.products%rowtype;
  v_fabric public.fabrics%rowtype;
  v_input jsonb;
  v_option jsonb;
  v_value jsonb;
  v_selected jsonb;
  v_snapshot jsonb := '[]'::jsonb;
  v_summary text[] := array[]::text[];
  v_option_id text;
  v_option_name text;
  v_value_id text;
  v_value_name text;
  v_surcharge numeric(10, 2) := 0;
  v_value_surcharge numeric(10, 2);
  v_option_type text;
  v_value_text text;
  v_legacy_text text := '';
begin
  select * into v_product
  from public.products
  where id = new.product_id and published and available;
  if not found then
    raise exception using errcode = '22023', message = 'Uno de los productos ya no está disponible.';
  end if;

  if v_product.fabric_mode <> 'none' and v_product.fabric_mode not in ('all', 'selected') then
    raise exception using errcode = '22023', message = 'La configuración de telas del producto no es válida.';
  end if;
  if v_product.fabric_mode <> 'none' then
    if new.fabric_id is null then
      raise exception using errcode = '22023', message = 'Selecciona una tela para continuar.';
    end if;
    select * into v_fabric from public.fabrics
    where id = new.fabric_id and published and availability_state = 'available';
    if not found then
      raise exception using errcode = '22023', message = 'Una tela del carrito ya no está disponible. Elige otra tela.';
    end if;
    if v_product.fabric_mode = 'selected' and not exists (
      select 1 from public.product_fabrics
      where product_id = v_product.id and fabric_id = v_fabric.id
    ) then
      raise exception using errcode = '22023', message = 'La tela seleccionada no es compatible con este producto.';
    end if;
    new.fabric_name := v_fabric.name;
  elsif new.fabric_id is not null then
    raise exception using errcode = '22023', message = 'Este producto no admite una selección de tela.';
  end if;

  begin
    v_input := coalesce(nullif(trim(new.personalization), ''), '{}')::jsonb;
  exception when invalid_text_representation then
    if left(trim(coalesce(new.personalization, '')), 1) = '{' then
      raise exception using errcode = '22023', message = 'Las opciones de personalización no son válidas.';
    end if;
    v_legacy_text := trim(coalesce(new.personalization, ''));
    v_input := '{}'::jsonb;
  end;
  if jsonb_typeof(v_input) is distinct from 'object' then
    raise exception using errcode = '22023', message = 'Las opciones de personalización no son válidas.';
  end if;

  for v_option in select value from jsonb_array_elements(v_product.customization_options) as options(value) loop
    if coalesce((v_option->>'enabled')::boolean, true) is false then
      continue;
    end if;
    v_option_id := coalesce(v_option->>'id', '');
    v_option_name := coalesce(v_option->>'name', '');
    v_option_type := coalesce(v_option->>'type', '');
    v_selected := v_input -> v_option_id;
    if coalesce((v_option->>'required')::boolean, false)
      and (v_selected is null or v_selected = 'null'::jsonb or v_selected = '""'::jsonb or v_selected = '[]'::jsonb) then
      raise exception using errcode = '22023', message = format('Completa la opción «%s».', v_option_name);
    end if;
    if v_selected is null or v_selected = 'null'::jsonb or v_selected = '""'::jsonb or v_selected = '[]'::jsonb then
      continue;
    end if;

    if v_option_type in ('select', 'radio', 'checkbox') then
      if v_option_type = 'checkbox' then
        if jsonb_typeof(v_selected) is distinct from 'array' then
          raise exception using errcode = '22023', message = format('Revisa la opción «%s».', v_option_name);
        end if;
        for v_value_id in select jsonb_array_elements_text(v_selected) loop
          select option_value into v_value from jsonb_array_elements(coalesce(v_option->'values', '[]'::jsonb)) as option_values(option_value)
          where option_value->>'id' = v_value_id and coalesce((option_value->>'enabled')::boolean, true);
          if v_value is null then
            raise exception using errcode = '22023', message = format('Una selección de «%s» ya no está disponible.', v_option_name);
          end if;
          v_value_name := coalesce(v_value->>'label', '');
          v_value_surcharge := coalesce((v_value->>'price')::numeric, 0);
          if v_value_surcharge < 0 then
            raise exception using errcode = '22023', message = format('El suplemento de «%s» no es válido.', v_option_name);
          end if;
          v_surcharge := v_surcharge + v_value_surcharge;
          v_snapshot := v_snapshot || jsonb_build_array(jsonb_build_object(
            'optionId', v_option_id, 'option', v_option_name,
            'valueId', v_value_id, 'value', v_value_name, 'price', v_value_surcharge
          ));
          v_summary := array_append(v_summary, v_option_name || ': ' || v_value_name);
          v_value := null;
        end loop;
      else
        if jsonb_typeof(v_selected) is distinct from 'string' then
          raise exception using errcode = '22023', message = format('Revisa la opción «%s».', v_option_name);
        end if;
        v_value_id := v_selected #>> '{}';
        select option_value into v_value from jsonb_array_elements(coalesce(v_option->'values', '[]'::jsonb)) as option_values(option_value)
        where option_value->>'id' = v_value_id and coalesce((option_value->>'enabled')::boolean, true);
        if v_value is null then
          raise exception using errcode = '22023', message = format('La selección de «%s» ya no está disponible.', v_option_name);
        end if;
        v_value_name := coalesce(v_value->>'label', '');
        v_value_surcharge := coalesce((v_value->>'price')::numeric, 0);
        if v_value_surcharge < 0 then
          raise exception using errcode = '22023', message = format('El suplemento de «%s» no es válido.', v_option_name);
        end if;
        v_surcharge := v_surcharge + v_value_surcharge;
        v_snapshot := v_snapshot || jsonb_build_array(jsonb_build_object(
          'optionId', v_option_id, 'option', v_option_name,
          'valueId', v_value_id, 'value', v_value_name, 'price', v_value_surcharge
        ));
        v_summary := array_append(v_summary, v_option_name || ': ' || v_value_name);
        v_value := null;
      end if;
    elsif v_option_type = 'text' then
      if jsonb_typeof(v_selected) is distinct from 'string' or length(v_selected #>> '{}') > 300 then
        raise exception using errcode = '22023', message = format('Revisa el texto de «%s».', v_option_name);
      end if;
      v_value_text := trim(v_selected #>> '{}');
      if coalesce((v_option->>'required')::boolean, false) and v_value_text = '' then
        raise exception using errcode = '22023', message = format('Completa la opción «%s».', v_option_name);
      end if;
      if v_value_text <> '' then
        v_snapshot := v_snapshot || jsonb_build_array(jsonb_build_object('optionId', v_option_id, 'option', v_option_name, 'value', v_value_text, 'price', 0));
        v_summary := array_append(v_summary, v_option_name || ': ' || v_value_text);
      end if;
    elsif v_option_type = 'number' then
      if jsonb_typeof(v_selected) not in ('number', 'string')
        or coalesce(v_selected #>> '{}', '') !~ '^-?[0-9]+([.][0-9]+)?$' then
        raise exception using errcode = '22023', message = format('Introduce un número válido para «%s».', v_option_name);
      end if;
      v_value_text := v_selected #>> '{}';
      if v_value_text::numeric < 0 then
        raise exception using errcode = '22023', message = format('Introduce un número positivo para «%s».', v_option_name);
      end if;
      if coalesce((v_option->>'pricePerUnit')::numeric, 0) < 0 then
        raise exception using errcode = '22023', message = format('El suplemento de «%s» no es válido.', v_option_name);
      end if;
      v_surcharge := v_surcharge + greatest(0, v_value_text::numeric) * coalesce((v_option->>'pricePerUnit')::numeric, 0);
      v_snapshot := v_snapshot || jsonb_build_array(jsonb_build_object('optionId', v_option_id, 'option', v_option_name, 'value', v_value_text, 'pricePerUnit', coalesce((v_option->>'pricePerUnit')::numeric, 0)));
      v_summary := array_append(v_summary, v_option_name || ': ' || v_value_text);
    else
      raise exception using errcode = '22023', message = format('La opción «%s» tiene un tipo no válido.', v_option_name);
    end if;
  end loop;

  new.personalization_options := v_snapshot;
  if v_legacy_text <> '' then
    v_summary := array_append(v_summary, v_legacy_text);
  end if;
  if cardinality(v_summary) > 0 then
    new.personalization := array_to_string(v_summary, ' · ');
  else
    new.personalization := '';
  end if;
  new.unit_price := v_product.price + v_surcharge;
  new.line_total := new.unit_price * new.quantity;
  return new;
end;
$$;

drop trigger if exists validate_order_item_configuration on public.order_items;
create trigger validate_order_item_configuration
  before insert on public.order_items
  for each row execute function public.validate_order_item_configuration();

create or replace function public.refresh_order_estimated_total()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_items_total numeric(10, 2);
  v_free_shipping_threshold numeric(10, 2);
begin
  v_items_total := coalesce((
    select sum(items.line_total) from public.order_items as items
    where items.order_id = new.id
  ), 0);
  select free_shipping_threshold into v_free_shipping_threshold
  from public.shipping_settings where id = 1;
  if new.shipping_cost_confirmed and v_free_shipping_threshold is not null
    and v_items_total >= v_free_shipping_threshold then
    new.shipping_cost := 0;
  elsif new.shipping_zone_id is not null and v_free_shipping_threshold is not null
    and v_items_total >= v_free_shipping_threshold then
    new.shipping_cost := 0;
    new.shipping_cost_confirmed := true;
  end if;
  new.estimated_total := v_items_total + case when new.shipping_cost_confirmed then new.shipping_cost else 0 end;
  return new;
end;
$$;

revoke all on function public.refresh_order_estimated_total() from public, anon, authenticated;

drop trigger if exists refresh_order_estimated_total on public.orders;
create trigger refresh_order_estimated_total
  before update of estimated_total on public.orders
  for each row execute function public.refresh_order_estimated_total();
