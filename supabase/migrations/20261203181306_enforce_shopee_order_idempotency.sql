-- Freeze order writes while the preflight and unique index are installed. The
-- preflight is read-only and runs before any schema or data change. The
-- Supabase migration runner wraps this file in its own transaction.
lock table public.orders in access exclusive mode;

do $$
declare
  invalid_count bigint;
  duplicate_id text;
begin
  select count(*) into invalid_count
  from public.orders
  where shopee_order_url is not null
    and shopee_order_url !~ '^https://(?:www[.])?shopee[.]vn/user/purchase/order/([0-9]+)/?(?:[?#].*)?$';
  if invalid_count > 0 then
    raise exception 'Shopee URL ID migration aborted: % existing non-null order URLs are not in the accepted Shopee path format', invalid_count;
  end if;

  select substring(shopee_order_url from '^https://(?:www[.])?shopee[.]vn/user/purchase/order/([0-9]+)/?(?:[?#].*)?$')
    into duplicate_id
  from public.orders
  where shopee_order_url is not null
  group by substring(shopee_order_url from '^https://(?:www[.])?shopee[.]vn/user/purchase/order/([0-9]+)/?(?:[?#].*)?$')
  having count(*) > 1
  order by count(*) desc, 1
  limit 1;
  if duplicate_id is not null then
    raise exception 'Shopee URL ID migration aborted: order ID % appears more than once; resolve duplicates without deleting data first', duplicate_id;
  end if;
end;
$$;

-- This is a path-derived Shopee order ID only; it is not Shopee API validation.
create or replace function public.shopee_order_id_from_url(p_url text)
returns text
language sql
immutable
parallel safe
set search_path = pg_catalog
as $$
  select substring(p_url from '^https://(?:www[.])?shopee[.]vn/user/purchase/order/([0-9]+)/?(?:[?#].*)?$')
$$;
revoke all on function public.shopee_order_id_from_url(text) from public, anon, authenticated;
grant execute on function public.shopee_order_id_from_url(text) to authenticated;

do $$
declare
  column_row record;
  generated_expression text;
  constraint_definition text;
begin
  select a.attnum, a.attgenerated, pg_get_expr(d.adbin, d.adrelid) as expression
  into column_row
  from pg_attribute a
  left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
  where a.attrelid = 'public.orders'::regclass
    and a.attname = 'shopee_order_id'
    and not a.attisdropped;

  if not found then
    alter table public.orders
      add column shopee_order_id text generated always as (public.shopee_order_id_from_url(shopee_order_url)) stored;
  else
    generated_expression := regexp_replace(lower(coalesce(column_row.expression, '')), '[[:space:]"()]', '', 'g');
    if column_row.attgenerated <> 's'
       or generated_expression not in (
         'public.shopee_order_id_from_urlshopee_order_url',
         'shopee_order_id_from_urlshopee_order_url'
       )
       or not exists (
         select 1
         from pg_attrdef expression
         join pg_depend dependency
           on dependency.classid = 'pg_attrdef'::regclass
          and dependency.objid = expression.oid
          and dependency.refclassid = 'pg_proc'::regclass
          and dependency.refobjid = 'public.shopee_order_id_from_url(text)'::regprocedure
         where expression.adrelid = 'public.orders'::regclass
           and expression.adnum = column_row.attnum
       ) then
      raise exception 'Existing public.orders.shopee_order_id is not the expected stored generated column; inspect and repair it before retrying';
    end if;
    if exists (
      select 1 from public.orders
      where shopee_order_id is distinct from public.shopee_order_id_from_url(shopee_order_url)
    ) then
      raise exception 'Existing public.orders.shopee_order_id values do not match Shopee URLs; inspect before retrying';
    end if;
  end if;

  select pg_get_constraintdef(oid) into constraint_definition
  from pg_constraint
  where conrelid = 'public.orders'::regclass
    and conname = 'orders_shopee_order_url_shape';
  if not found then
    alter table public.orders
      add constraint orders_shopee_order_url_shape check (
        shopee_order_url is null or shopee_order_id is not null
      );
  elsif lower(regexp_replace(constraint_definition, '[[:space:]"()]', '', 'g'))
        not like '%shopee_order_urlisnullorshopee_order_idisnotnull%' then
    raise exception 'Existing orders_shopee_order_url_shape constraint differs from the expected definition; inspect before retrying';
  end if;
end;
$$;

create unique index if not exists orders_shopee_order_id_unique
  on public.orders (shopee_order_id) where shopee_order_id is not null;

do $$
declare
  index_unique boolean;
  index_valid boolean;
  key_count smallint;
  first_key text;
  predicate text;
begin
  select i.indisunique, i.indisvalid, i.indnkeyatts, a.attname,
         regexp_replace(lower(pg_get_expr(i.indpred, i.indrelid)), '[[:space:]"()]', '', 'g')
  into index_unique, index_valid, key_count, first_key, predicate
  from pg_index i
  join pg_class idx on idx.oid = i.indexrelid
  join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
  where idx.oid = to_regclass('public.orders_shopee_order_id_unique');

  if not found or index_unique is distinct from true or index_valid is distinct from true
     or key_count <> 1 or first_key <> 'shopee_order_id'
     or predicate <> 'shopee_order_idisnotnull' then
    raise exception 'orders_shopee_order_id_unique is absent or differs from the required unique partial index; inspect before retrying';
  end if;
end;
$$;

-- Install the trigger target before creating or validating any trigger that
-- points at it. CREATE OR REPLACE preserves the function OID for existing
-- triggers while ensuring they receive this migration's canonicalization.
create or replace function public.normalize_shopee_order_url()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  parsed_order_id text;
begin
  if new.shopee_order_url is null then
    return new;
  end if;

  parsed_order_id := public.shopee_order_id_from_url(new.shopee_order_url);
  if parsed_order_id is null then
    raise exception 'Shopee order URL is invalid';
  end if;

  new.shopee_order_url := 'https://shopee.vn/user/purchase/order/' || parsed_order_id;
  return new;
end;
$$;

revoke all on function public.normalize_shopee_order_url() from public, anon, authenticated;

do $$
declare
  function_oid oid;
  function_source text;
  function_security_definer boolean;
  function_config text[];
begin
  select p.oid, p.prosrc, p.prosecdef, p.proconfig
  into function_oid, function_source, function_security_definer, function_config
  from pg_proc p
  where p.oid = 'public.normalize_shopee_order_url()'::regprocedure;

  if not found
     or function_security_definer is distinct from true
     or not coalesce('search_path=pg_catalog, public' = any(function_config), false)
     or position('shopee_order_id_from_url' in function_source) = 0
     or position('Shopee order URL is invalid' in function_source) = 0
     or position('https://shopee.vn/user/purchase/order/' in function_source) = 0 then
    raise exception 'normalize_shopee_order_url() does not have the expected canonicalization body/security; inspect before retrying';
  end if;

  if exists (
    select 1
    from pg_trigger t
    where t.tgrelid = 'public.orders'::regclass
      and t.tgname = 'normalize_shopee_order_url_before_write'
      and not t.tgisinternal
      and t.tgfoid <> function_oid
  ) then
    raise exception 'Existing order URL trigger does not call the verified normalize_shopee_order_url() function';
  end if;
end;
$$;

do $$
declare
  trigger_function text;
  trigger_schema text;
  trigger_type smallint;
  trigger_enabled "char";
  trigger_definition text;
begin
  select p.proname, n.nspname, t.tgtype, t.tgenabled, pg_get_triggerdef(t.oid)
  into trigger_function, trigger_schema, trigger_type, trigger_enabled, trigger_definition
  from pg_trigger t
  join pg_proc p on p.oid = t.tgfoid
  join pg_namespace n on n.oid = p.pronamespace
  where t.tgrelid = 'public.orders'::regclass
    and t.tgname = 'normalize_shopee_order_url_before_write'
    and not t.tgisinternal;
  if not found then
    create trigger normalize_shopee_order_url_before_write
      before insert or update of shopee_order_url on public.orders
      for each row execute function public.normalize_shopee_order_url();
  elsif trigger_function <> 'normalize_shopee_order_url'
     or trigger_schema <> 'public'
     or trigger_type <> 23
     or trigger_enabled not in ('O', 'A')
     or regexp_replace(lower(trigger_definition), '[[:space:]"()]', '', 'g')
        not in (
          'createtriggernormalize_shopee_order_url_before_writebeforeinsertorupdateofshopee_order_urlonpublic.ordersforeachrowexecutefunctionpublic.normalize_shopee_order_url',
          'createtriggernormalize_shopee_order_url_before_writebeforeinsertorupdateofshopee_order_urlonpublic.ordersforeachrowexecutefunctionnormalize_shopee_order_url'
        ) then
    raise exception 'Existing normalize_shopee_order_url_before_write trigger differs from the required definition; inspect before retrying';
  end if;
end;
$$;

create or replace function public.update_order(
  p_order_id uuid,
  p_placed_at date,
  p_description text,
  p_amount bigint,
  p_billing_cycle_id uuid,
  p_notes text default null,
  p_shopee_order_url text default null
)
returns void language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  original_cycle_id uuid;
  order_row public.orders%rowtype;
  has_allocations boolean;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Only an authenticated admin can update an order';
  end if;
  if p_order_id is null or p_placed_at is null or p_billing_cycle_id is null
     or p_description is null or btrim(p_description) = '' or p_amount is null or p_amount <= 0 then
    raise exception 'Order date, description, amount, and billing cycle are required';
  end if;
  if p_shopee_order_url is not null and public.shopee_order_id_from_url(p_shopee_order_url) is null then
    raise exception 'Shopee order URL is invalid';
  end if;

  perform pg_advisory_xact_lock(183674, 1);
  select billing_cycle_id into original_cycle_id from public.orders where id = p_order_id;
  if not found then raise exception 'Order not found'; end if;

  perform c.id
  from public.billing_cycles c
  where c.id in (original_cycle_id, p_billing_cycle_id)
  order by c.starts_on, c.id
  for update of c;
  if exists (
    select 1 from public.billing_cycles c
    where c.id in (original_cycle_id, p_billing_cycle_id) and c.status = 'closed'
  ) then raise exception 'Cannot change an order in a closed billing cycle'; end if;

  select * into order_row from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if order_row.billing_cycle_id is distinct from original_cycle_id then
    raise exception 'Order changed while the update was processing; retry';
  end if;
  if order_row.deleted_at is not null then raise exception 'Restore the order before editing it'; end if;

  select exists (select 1 from public.payment_allocations where order_id = p_order_id)
  into has_allocations;
  if has_allocations and (
    p_placed_at is distinct from order_row.placed_at
    or p_amount is distinct from order_row.amount
    or p_billing_cycle_id is distinct from order_row.billing_cycle_id
  ) then
    raise exception 'Amount, date, and billing cycle cannot change after an order has payment allocations';
  end if;

  update public.orders
  set placed_at = p_placed_at,
      description = p_description,
      amount = p_amount,
      billing_cycle_id = p_billing_cycle_id,
      notes = p_notes,
      shopee_order_url = p_shopee_order_url,
      updated_at = now()
  where id = p_order_id;
end;
$$;

-- Create the cycle and its order atomically. A newly created cycle carries
-- forward the immediately prior closed cycle's current closing snapshot.

create or replace function public.create_order_with_snapshot(
  p_delivery_date date,
  p_description text,
  p_amount bigint,
  p_shopee_order_url text default null,
  p_item_snapshot jsonb default null
)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  cycle_anchor date;
  cycle_start date;
  cycle_end date;
  cycle_label text;
  covering_cycle_count integer := 0;
  prior_cycle_count integer := 0;
  cycle_opening_balance bigint := 0;
  parsed_shopee_order_id text;
  cycle_row public.billing_cycles%rowtype;
  prior_cycle_row public.billing_cycles%rowtype;
  order_row public.orders%rowtype;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Only an authenticated admin can create an order';
  end if;
  if p_delivery_date is null or p_description is null or btrim(p_description) = ''
     or p_amount is null or p_amount <= 0 then
    raise exception 'Delivery date, description, and positive amount are required';
  end if;
  if p_item_snapshot is not null and not public.is_valid_order_item_snapshot(p_item_snapshot) then
    raise exception 'Order item snapshot is invalid';
  end if;
  if p_shopee_order_url is not null then
    parsed_shopee_order_id := public.shopee_order_id_from_url(p_shopee_order_url);
    if parsed_shopee_order_id is null then
      raise exception 'Shopee order URL is invalid';
    end if;
  end if;

  -- Match the current 21st-to-20th billing-cycle label/range calculation.
  cycle_anchor := date_trunc('month', p_delivery_date::timestamp)::date;
  if extract(day from p_delivery_date) >= 21 then
    cycle_anchor := (cycle_anchor + interval '1 month')::date;
  end if;
  cycle_start := (cycle_anchor - interval '1 month' + interval '20 days')::date;
  cycle_end := (cycle_anchor + interval '19 days')::date;
  cycle_label := to_char(cycle_anchor, 'MM.YYYY');

  -- Use the same serialization lock as order writes, payments, and cycle close.
  perform pg_advisory_xact_lock(183674, 1);
  if parsed_shopee_order_id is not null then
    select * into order_row from public.orders
    where shopee_order_id = parsed_shopee_order_id
    order by created_at, id
    limit 1;
    if found then
      return jsonb_build_object(
        'result', 'duplicate',
        'order', jsonb_build_object(
          'id', order_row.id,
          'description', order_row.description,
          'placed_at', order_row.placed_at,
          'billing_cycle_id', order_row.billing_cycle_id
        )
      );
    end if;
  end if;
  -- Also serialize Admin REST cycle inserts that do not use the advisory lock,
  -- so the overlapping-cycle check cannot race a direct insert.
  lock table public.billing_cycles in share row exclusive mode;

  for cycle_row in
    select * from public.billing_cycles
    where starts_on <= p_delivery_date and ends_on >= p_delivery_date
    order by starts_on, id
    for update
  loop
    covering_cycle_count := covering_cycle_count + 1;
    if covering_cycle_count > 1 then
      raise exception 'Order date falls within multiple billing cycles';
    end if;
  end loop;

  if covering_cycle_count = 1 then
    if cycle_row.label is distinct from cycle_label
       or cycle_row.starts_on is distinct from cycle_start
       or cycle_row.ends_on is distinct from cycle_end then
      raise exception 'Billing cycle does not match the order date';
    end if;
  else
    select * into cycle_row
    from public.billing_cycles
    where label = cycle_label
    for update;

    if found then
      if cycle_row.starts_on is distinct from cycle_start
         or cycle_row.ends_on is distinct from cycle_end then
        raise exception 'Billing cycle dates do not match the order date';
      end if;
    else
      for prior_cycle_row in
        select * from public.billing_cycles
        where ends_on = cycle_start - 1
        order by starts_on, id
        for update
      loop
        prior_cycle_count := prior_cycle_count + 1;
        if prior_cycle_count > 1 then
          raise exception 'The immediately prior billing cycle is ambiguous';
        end if;
      end loop;

      if prior_cycle_count = 1 and prior_cycle_row.status = 'closed' then
        select closing_balance into cycle_opening_balance
        from public.cycle_closings
        where billing_cycle_id = prior_cycle_row.id
          and is_current
          and reopened_at is null
        for update;
        if not found then
          raise exception 'Immediately prior closed billing cycle has no current unreopened closing snapshot';
        end if;
      end if;

      begin
        insert into public.billing_cycles (label, starts_on, ends_on, opening_balance)
        values (cycle_label, cycle_start, cycle_end, cycle_opening_balance)
        returning * into cycle_row;
      exception when unique_violation then
        -- A direct Admin cycle insert can race this function; reuse only the
        -- canonical cycle, and let the surrounding transaction stay atomic.
        select * into cycle_row
        from public.billing_cycles
        where label = cycle_label
        for update;
        if not found then raise exception 'Billing cycle could not be created'; end if;
        if cycle_row.starts_on is distinct from cycle_start
           or cycle_row.ends_on is distinct from cycle_end then
          raise exception 'Billing cycle dates do not match the order date';
        end if;
      end;
    end if;
  end if;

  if cycle_row.status = 'closed' then
    raise exception 'Cannot add an order to a closed billing cycle';
  end if;

  insert into public.orders (
    billing_cycle_id, placed_at, description, amount, shopee_order_url, item_snapshot
  ) values (
    cycle_row.id, p_delivery_date, btrim(p_description), p_amount, p_shopee_order_url, p_item_snapshot
  ) returning * into order_row;

  return jsonb_build_object(
    'order', to_jsonb(order_row),
    'cycle', to_jsonb(cycle_row)
  );
end;
$$;

-- Imported orders use a separate server-enforced contract; no client boolean
-- can opt out of snapshot validation. Manual/legacy creates remain supported
-- through create_order_with_snapshot.
create or replace function public.create_imported_order_with_snapshot(
  p_delivery_date date,
  p_description text,
  p_amount bigint,
  p_shopee_order_url text,
  p_item_snapshot jsonb
)
returns jsonb
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Only an authenticated admin can import an order';
  end if;
  if p_item_snapshot is null or not public.is_valid_order_item_snapshot(p_item_snapshot) then
    raise exception 'Imported orders require a valid nonempty item snapshot';
  end if;
  if p_shopee_order_url is null
     or public.shopee_order_id_from_url(p_shopee_order_url) is null then
    raise exception 'Imported orders require a valid Shopee order URL';
  end if;

  return public.create_order_with_snapshot(
    p_delivery_date,
    p_description,
    p_amount,
    p_shopee_order_url,
    p_item_snapshot
  );
end;
$$;

create or replace function public.update_order_for_delivery(
  p_order_id uuid,
  p_delivery_date date,
  p_description text,
  p_amount bigint,
  p_notes text default null,
  p_shopee_order_url text default null
)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  cycle_anchor date;
  cycle_start date;
  cycle_end date;
  cycle_label text;
  covering_cycle_count integer := 0;
  prior_cycle_count integer := 0;
  cycle_opening_balance bigint := 0;
  original_cycle_id uuid;
  cycle_row public.billing_cycles%rowtype;
  prior_cycle_row public.billing_cycles%rowtype;
  order_row public.orders%rowtype;
  has_allocations boolean;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Only an authenticated admin can update an order';
  end if;
  if p_order_id is null or p_delivery_date is null or p_description is null
     or btrim(p_description) = '' or p_amount is null or p_amount <= 0 then
    raise exception 'Order delivery date, description, and positive amount are required';
  end if;
  if p_shopee_order_url is not null and public.shopee_order_id_from_url(p_shopee_order_url) is null then
    raise exception 'Shopee order URL is invalid';
  end if;

  perform pg_advisory_xact_lock(183674, 1);
  lock table public.billing_cycles in share row exclusive mode;

  select billing_cycle_id into original_cycle_id from public.orders where id = p_order_id;
  if not found then raise exception 'Order not found'; end if;

  cycle_anchor := date_trunc('month', p_delivery_date::timestamp)::date;
  if extract(day from p_delivery_date) >= 21 then
    cycle_anchor := (cycle_anchor + interval '1 month')::date;
  end if;
  cycle_start := (cycle_anchor - interval '1 month' + interval '20 days')::date;
  cycle_end := (cycle_anchor + interval '19 days')::date;
  cycle_label := to_char(cycle_anchor, 'MM.YYYY');

  for cycle_row in
    select * from public.billing_cycles
    where starts_on <= p_delivery_date and ends_on >= p_delivery_date
    order by starts_on, id
    for update
  loop
    covering_cycle_count := covering_cycle_count + 1;
    if covering_cycle_count > 1 then
      raise exception 'Delivery date falls within multiple billing cycles';
    end if;
  end loop;

  if covering_cycle_count = 1 then
    if cycle_row.label is distinct from cycle_label
       or cycle_row.starts_on is distinct from cycle_start
       or cycle_row.ends_on is distinct from cycle_end then
      raise exception 'Billing cycle does not match the delivery date';
    end if;
  else
    select * into cycle_row from public.billing_cycles
    where label = cycle_label for update;

    if found then
      if cycle_row.starts_on is distinct from cycle_start
         or cycle_row.ends_on is distinct from cycle_end then
        raise exception 'Billing cycle dates do not match the delivery date';
      end if;
    else
      for prior_cycle_row in
        select * from public.billing_cycles
        where ends_on = cycle_start - 1
        order by starts_on, id
        for update
      loop
        prior_cycle_count := prior_cycle_count + 1;
        if prior_cycle_count > 1 then
          raise exception 'The immediately prior billing cycle is ambiguous';
        end if;
      end loop;

      if prior_cycle_count = 1 and prior_cycle_row.status = 'closed' then
        select closing_balance into cycle_opening_balance
        from public.cycle_closings
        where billing_cycle_id = prior_cycle_row.id
          and is_current and reopened_at is null
        for update;
        if not found then
          raise exception 'Immediately prior closed billing cycle has no current unreopened closing snapshot';
        end if;
      end if;

      insert into public.billing_cycles (label, starts_on, ends_on, opening_balance)
      values (cycle_label, cycle_start, cycle_end, cycle_opening_balance)
      returning * into cycle_row;
    end if;
  end if;

  -- Lock old and target cycles in deterministic order before locking the order.
  perform c.id
  from public.billing_cycles c
  where c.id in (original_cycle_id, cycle_row.id)
  order by c.starts_on, c.id
  for update of c;

  if exists (
    select 1 from public.billing_cycles c
    where c.id in (original_cycle_id, cycle_row.id) and c.status = 'closed'
  ) then
    raise exception 'Cannot change an order in a closed billing cycle';
  end if;

  select * into order_row from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if order_row.billing_cycle_id is distinct from original_cycle_id then
    raise exception 'Order changed while the update was processing; retry';
  end if;
  if order_row.deleted_at is not null then
    raise exception 'Restore the order before editing it';
  end if;

  select exists (select 1 from public.payment_allocations where order_id = p_order_id)
  into has_allocations;
  if has_allocations and (
    p_delivery_date is distinct from order_row.placed_at
    or p_amount is distinct from order_row.amount
    or cycle_row.id is distinct from order_row.billing_cycle_id
  ) then
    raise exception 'Amount, date, and billing cycle cannot change after an order has payment allocations';
  end if;

  update public.orders
  set placed_at = p_delivery_date,
      description = p_description,
      amount = p_amount,
      billing_cycle_id = cycle_row.id,
      notes = p_notes,
      shopee_order_url = p_shopee_order_url,
      updated_at = now()
  where id = p_order_id
  returning * into order_row;

  return jsonb_build_object('order', to_jsonb(order_row), 'cycle', to_jsonb(cycle_row));
end;
$$;

revoke all on function public.update_order_for_delivery(uuid, date, text, bigint, text, text)
  from public, anon, authenticated;
grant execute on function public.update_order_for_delivery(uuid, date, text, bigint, text, text)
  to authenticated;
revoke all on function public.create_imported_order_with_snapshot(date, text, bigint, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_imported_order_with_snapshot(date, text, bigint, text, jsonb)
  to authenticated;
-- The current application uses update_order_for_delivery. The older RPC trusts
-- a client-supplied billing_cycle_id and is not safe for authenticated callers.
revoke all on function public.update_order(uuid, date, text, bigint, uuid, text, text)
  from public, anon, authenticated;
-- All order insertion is atomic and Admin-guarded through RPCs.
revoke insert (placed_at, description, amount, billing_cycle_id, notes, shopee_order_url, item_snapshot)
  on table public.orders from public, anon, authenticated;
revoke insert on table public.orders from public, anon, authenticated;
revoke insert (label, starts_on, ends_on) on table public.billing_cycles
  from public, anon, authenticated;
