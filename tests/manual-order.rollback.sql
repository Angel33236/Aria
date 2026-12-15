begin;
do $qa$
declare
  admin_id uuid;
  k uuid := gen_random_uuid();
  payload jsonb := jsonb_build_object('name','ARIA QA','phone','000000000','address','Prueba no enviar','postal','28001','city','Madrid','country','España','channel','email','email','test@example.invalid','privacy',true,'notify',true,'shipping',2.50,'lines',jsonb_build_array(jsonb_build_object('productId','cinta-llaves','fabricId','vichy-rosa','options','{}'::jsonb,'quantity',2),jsonb_build_object('productId','cinta-llaves','fabricId','vichy-azul','options','{}'::jsonb,'quantity',1)));
  r jsonb;
begin
  begin
    perform public.admin_create_manual_order(k,payload);
    raise exception 'anonymous access';
  exception when insufficient_privilege then null;
  end;
  select user_id into strict admin_id from public.admin_users a join auth.users u on u.id=a.user_id where u.email_confirmed_at is not null order by a.user_id limit 1;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  r := public.admin_create_manual_order(k,payload);
  if not exists(select 1 from public.orders where id=(r->>'id')::uuid and estimated_total=shipping_cost+(select 3*coalesce(promotional_price,price) from public.products where id='cinta-llaves') and user_id is null) then raise exception 'total'; end if;
  if (select count(*) from public.order_items where order_id=(r->>'id')::uuid)<>2 then raise exception 'missing lines'; end if;
  if not exists(select 1 from public.order_notifications where id=(r->>'notification')::uuid and status='pending') then raise exception 'notice'; end if;
  if (public.admin_create_manual_order(k,payload)->>'duplicate') is distinct from 'true' then raise exception 'duplicate'; end if;
end $qa$;
rollback;