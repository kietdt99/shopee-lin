-- Require an explicit Admin delivery attestation and a caller-generated idempotency key.
-- Existing orders retain NULL keys; no historical financial or order data is rewritten.
-- The unique index protects any UUID key used on new Admin RPC writes.
alter table public.orders
  add column if not exists request_idempotency_key uuid,
  add column if not exists create_request_payload jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.orders'::regclass and conname = 'orders_create_request_payload_valid') then
    alter table public.orders add constraint orders_create_request_payload_valid check (
      (request_idempotency_key is null and create_request_payload is null)
      or (request_idempotency_key is not null and create_request_payload is not null and jsonb_typeof(create_request_payload) = 'object')
    );
  end if;
end;
$$;
create unique index if not exists orders_request_idempotency_key_unique
  on public.orders (request_idempotency_key) where request_idempotency_key is not null;

-- Remove all prior create overloads so no authenticated caller can bypass the
-- required delivery attestation or retry key through a stale RPC signature.
-- Conditional revokes make a rerun safe after the functions have been dropped.
do $$
begin
  if to_regprocedure('public.create_imported_order_with_snapshot(date,text,bigint,text,jsonb)') is not null then
    execute 'revoke all on function public.create_imported_order_with_snapshot(date,text,bigint,text,jsonb) from public, anon, authenticated';
    execute 'drop function public.create_imported_order_with_snapshot(date,text,bigint,text,jsonb)';
  end if;
  if to_regprocedure('public.create_imported_order_with_snapshot(date,text,bigint,boolean,text,jsonb)') is not null then
    execute 'revoke all on function public.create_imported_order_with_snapshot(date,text,bigint,boolean,text,jsonb) from public, anon, authenticated';
    execute 'drop function public.create_imported_order_with_snapshot(date,text,bigint,boolean,text,jsonb)';
  end if;
  if to_regprocedure('public.create_order_with_snapshot(date,text,bigint,text,jsonb)') is not null then
    execute 'revoke all on function public.create_order_with_snapshot(date,text,bigint,text,jsonb) from public, anon, authenticated';
    execute 'drop function public.create_order_with_snapshot(date,text,bigint,text,jsonb)';
  end if;
  if to_regprocedure('public.create_order_with_snapshot(date,text,bigint,boolean,text,jsonb)') is not null then
    execute 'revoke all on function public.create_order_with_snapshot(date,text,bigint,boolean,text,jsonb) from public, anon, authenticated';
    execute 'drop function public.create_order_with_snapshot(date,text,bigint,boolean,text,jsonb)';
  end if;
end;
$$;

-- Admin order creation is only available through this transactional function.
revoke insert on table public.orders from public, anon, authenticated;
revoke insert (placed_at, description, amount, billing_cycle_id, notes, shopee_order_url, item_snapshot, request_idempotency_key, create_request_payload)
  on table public.orders from public, anon, authenticated;
create or replace function public.create_order_with_snapshot(
  p_delivery_date date,
  p_description text,
  p_amount bigint,
  p_delivery_confirmed boolean,
  p_idempotency_key uuid,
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
  request_payload jsonb;
  cycle_row public.billing_cycles%rowtype;
  prior_cycle_row public.billing_cycles%rowtype;
  order_row public.orders%rowtype;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Only an authenticated admin can create an order';
  end if;
  if p_delivery_confirmed is distinct from true then
    raise exception 'Admin must confirm the order was delivered before saving';
  end if;
  if p_idempotency_key is null then
    raise exception 'An order idempotency key is required';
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

  request_payload := jsonb_build_object('delivery_date', p_delivery_date,
    'description', btrim(p_description), 'amount', p_amount,
    'shopee_order_id', parsed_shopee_order_id, 'item_snapshot', p_item_snapshot);

  -- Serialize retries and order/cycle writes together. A request key protects
  -- retries even when no Shopee URL is supplied.
  perform pg_advisory_xact_lock(183674, 1);
  select * into order_row from public.orders
  where request_idempotency_key = p_idempotency_key;
  if found then
    if order_row.placed_at is distinct from p_delivery_date
       or order_row.description is distinct from btrim(p_description)
       or order_row.amount is distinct from p_amount
       or order_row.shopee_order_id is distinct from parsed_shopee_order_id
       or order_row.create_request_payload is distinct from request_payload then
      raise exception using errcode = '23505',
        message = 'Idempotency key was already used with a different order payload';
    end if;
    select * into cycle_row from public.billing_cycles where id = order_row.billing_cycle_id;
    if not found then raise exception 'Saved order billing cycle could not be found'; end if;
    return jsonb_build_object(
      'result', 'idempotent_replay',
      'order', to_jsonb(order_row),
      'cycle', to_jsonb(cycle_row)
    );
  end if;

  -- A distinct request key must not create a second order for the same
  -- path-derived Shopee identity. This does not verify or fetch Shopee data.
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

  cycle_anchor := date_trunc('month', p_delivery_date::timestamp)::date;
  if extract(day from p_delivery_date) >= 21 then
    cycle_anchor := (cycle_anchor + interval '1 month')::date;
  end if;
  cycle_start := (cycle_anchor - interval '1 month' + interval '20 days')::date;
  cycle_end := (cycle_anchor + interval '19 days')::date;
  cycle_label := to_char(cycle_anchor, 'MM.YYYY');

  -- Serialize Admin REST cycle inserts which do not use the advisory lock.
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
    select * into cycle_row from public.billing_cycles where label = cycle_label for update;
    if found then
      if cycle_row.starts_on is distinct from cycle_start
         or cycle_row.ends_on is distinct from cycle_end then
        raise exception 'Billing cycle dates do not match the order date';
      end if;
    else
      for prior_cycle_row in
        select * from public.billing_cycles
        where ends_on = cycle_start - 1
        order by starts_on, id for update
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
          and is_current and reopened_at is null for update;
        if not found then
          raise exception 'Immediately prior closed billing cycle has no current unreopened closing snapshot';
        end if;
      end if;
      begin
        insert into public.billing_cycles (label, starts_on, ends_on, opening_balance)
        values (cycle_label, cycle_start, cycle_end, cycle_opening_balance)
        returning * into cycle_row;
      exception when unique_violation then
        select * into cycle_row from public.billing_cycles where label = cycle_label for update;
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
    billing_cycle_id, placed_at, description, amount, shopee_order_url, item_snapshot, request_idempotency_key, create_request_payload
  ) values (
    cycle_row.id, p_delivery_date, btrim(p_description), p_amount, p_shopee_order_url, p_item_snapshot, p_idempotency_key, request_payload
  ) returning * into order_row;
  return jsonb_build_object('order', to_jsonb(order_row), 'cycle', to_jsonb(cycle_row));
end;
$$;
revoke all on function public.create_order_with_snapshot(date, text, bigint, boolean, uuid, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_order_with_snapshot(date, text, bigint, boolean, uuid, text, jsonb)
  to authenticated;
