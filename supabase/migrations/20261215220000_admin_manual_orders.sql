-- Only staff may record an offline order. Never attach it to an account by email alone.
create or replace function public.admin_create_manual_order(p_key uuid, p_order jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  oid_new uuid;
  ref text;
  line jsonb;
  qty integer;
  item_product public.products%rowtype;
  amount numeric;
  total numeric := 0;
  shipping numeric;
  mail text := lower(trim(p_order->>'email'));
  notice uuid;
  seq text;
begin
  if public.is_admin() is not true or auth.uid() is null then
    raise exception using errcode='42501', message='Se requieren permisos de administración.';
  end if;
  if p_key is null or jsonb_typeof(p_order) is distinct from 'object'
    or octet_length(p_order::text)>64000
    or p_order->>'privacy' is distinct from 'true'
    or coalesce(mail,'') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or length(mail)>254
    or coalesce(p_order->>'channel','') not in ('email','instagram')
    or jsonb_typeof(p_order->'lines') is distinct from 'array'
    or coalesce(p_order->>'shipping','') !~ '^[0-9]{1,5}([.][0-9]{1,2})?$'
    or exists (select 1 from unnest(array['name','address','city','postal','country','phone']) k
               where length(trim(coalesce(p_order->>k,''))) not between 2 and 250)
  then raise exception 'Revisa los datos de contacto, la dirección y la privacidad.'; end if;
  if jsonb_array_length(p_order->'lines') not between 1 and 50 then raise exception 'Añade entre 1 y 50 productos.'; end if;
  shipping := (p_order->>'shipping')::numeric;
  perform pg_advisory_xact_lock(hashtextextended(p_key::text,0));
  select id,reference into oid_new,ref from public.orders where idempotency_key=p_key;
  if found then return jsonb_build_object('id',oid_new,'reference',ref,'duplicate',true); end if;
  seq := nextval('public.order_reference_seq')::text;
  ref := 'ARIA-'||to_char(current_date,'YYYY')||'-'||lpad(seq,greatest(4,length(seq)),'0');
  insert into public.orders(reference,idempotency_key,email_token_hash,customer_name,customer_email,customer_phone,
    delivery_method,shipping_address,postal_code,city,province,country,shipping_cost,shipping_cost_confirmed,
    checkout_method,instagram_username,privacy_accepted_at)
  values(ref,p_key,md5(gen_random_uuid()::text),trim(p_order->>'name'),mail,trim(p_order->>'phone'),
    'shipping',trim(p_order->>'address'),trim(p_order->>'postal'),trim(p_order->>'city'),coalesce(p_order->>'province',''),
    trim(p_order->>'country'),shipping,true,p_order->>'channel',coalesce(p_order->>'instagram',''),now())
  returning id into oid_new;
  for line in select value from jsonb_array_elements(p_order->'lines') loop
    if coalesce(line->>'quantity','') !~ '^[1-9][0-9]?$'
      or length(coalesce(line->>'details',''))>500
      or jsonb_typeof(line->'options') is distinct from 'object'
    then raise exception 'Revisa cantidades y opciones de producto.'; end if;
    select * into item_product from public.products
      where id=line->>'productId' and published and available and archived_at is null;
    if not found then raise exception 'El producto ya no está disponible.'; end if;
    qty := (line->>'quantity')::integer;
    insert into public.order_items(order_id,product_id,product_name,product_image_url,quantity,unit_price,line_total,fabric_id,personalization,item_notes)
    values(oid_new,item_product.id,item_product.name,coalesce(item_product.image_url,''),qty,item_product.price,qty*item_product.price,
      nullif(line->>'fabricId',''),(line->'options')::text,coalesce(line->>'details',''))
    returning line_total into amount;
    total := total+amount;
  end loop;
  update public.orders set estimated_total=total+shipping where id=oid_new;
  insert into public.order_status_history(order_id,status,changed_by) values(oid_new,'pending_review',auth.uid());
  insert into public.order_admin_notes(order_id,admin_id,note) values(oid_new,auth.uid(),'Alta manual. '||coalesce(p_order->>'note',''));
  if p_order->>'notify'='true' then
    insert into public.order_notifications(order_id,notification_type,event_key,recipient_email)
    values(oid_new,'customer_received','created',mail) returning id into notice;
  end if;
  return jsonb_build_object('id',oid_new,'reference',ref,'notification',notice);
end;
$$;
revoke all on function public.admin_create_manual_order(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.admin_create_manual_order(uuid,jsonb) to authenticated;
