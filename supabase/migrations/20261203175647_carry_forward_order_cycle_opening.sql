-- Require extracted names and variants to arrive canonicalized. Empty or
-- whitespace-only variants must be represented as JSON null by the caller.
create or replace function public.is_valid_order_item_snapshot(p_snapshot jsonb)
returns boolean
language plpgsql
immutable
set search_path = pg_catalog
as $$
declare
  item_value jsonb;
  name_value text;
  variant_value text;
  quantity_text text;
  quantity_value bigint;
begin
  if p_snapshot is null or jsonb_typeof(p_snapshot) <> 'object'
     or (select count(*) from jsonb_object_keys(p_snapshot)) <> 2
     or not (p_snapshot ? 'schemaVersion')
     or not (p_snapshot ? 'items') then
    return false;
  end if;

  if jsonb_typeof(p_snapshot -> 'schemaVersion') <> 'number'
     or (p_snapshot ->> 'schemaVersion') <> '1'
     or jsonb_typeof(p_snapshot -> 'items') <> 'array'
     or jsonb_array_length(p_snapshot -> 'items') = 0 then
    return false;
  end if;

  for item_value in
    select entry.value from jsonb_array_elements(p_snapshot -> 'items') as entry(value)
  loop
    if jsonb_typeof(item_value) <> 'object'
       or (select count(*) from jsonb_object_keys(item_value)) <> 3
       or not (item_value ? 'name')
       or not (item_value ? 'variant')
       or not (item_value ? 'quantity')
       or jsonb_typeof(item_value -> 'name') <> 'string'
       or jsonb_typeof(item_value -> 'variant') not in ('string', 'null')
       or jsonb_typeof(item_value -> 'quantity') <> 'number' then
      return false;
    end if;

    name_value := item_value ->> 'name';
    if name_value = '' or name_value <> btrim(name_value) then
      return false;
    end if;
    if jsonb_typeof(item_value -> 'variant') = 'string' then
      variant_value := item_value ->> 'variant';
      if variant_value = '' or variant_value <> btrim(variant_value) then
        return false;
      end if;
    end if;

    -- Accept positive JSON integer tokens only; reject decimals and exponents.
    quantity_text := item_value ->> 'quantity';
    if quantity_text !~ '^[1-9][0-9]*$' or char_length(quantity_text) > 10 then
      return false;
    end if;
    quantity_value := quantity_text::bigint;
    if quantity_value > 2147483647 then
      return false;
    end if;
  end loop;

  return true;
end;
$$;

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

  cycle_anchor := date_trunc('month', p_delivery_date::timestamp)::date;
  if extract(day from p_delivery_date) >= 21 then
    cycle_anchor := (cycle_anchor + interval '1 month')::date;
  end if;
  cycle_start := (cycle_anchor - interval '1 month' + interval '20 days')::date;
  cycle_end := (cycle_anchor + interval '19 days')::date;
  cycle_label := to_char(cycle_anchor, 'MM.YYYY');

  perform pg_advisory_xact_lock(183674, 1);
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

  return jsonb_build_object('order', to_jsonb(order_row), 'cycle', to_jsonb(cycle_row));
end;
$$;

create or replace function public.reopen_billing_cycle(p_cycle_id uuid)
returns void language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  cycle_row public.billing_cycles%rowtype;
  closing_row public.cycle_closings%rowtype;
begin
  if not public.is_admin() then raise exception 'Only an admin can reopen a cycle'; end if;
  perform pg_advisory_xact_lock(183674, 1);
  select * into cycle_row from public.billing_cycles where id = p_cycle_id for update;
  if not found or cycle_row.status <> 'closed' then raise exception 'Billing cycle is not closed'; end if;

  if exists (
    select 1
    from public.billing_cycles downstream
    where downstream.starts_on > cycle_row.starts_on
      and downstream.status = 'closed'
  ) then
    raise exception 'Reopen later closed billing cycles first to avoid invalidating their snapshots';
  end if;

  select * into closing_row from public.cycle_closings
  where billing_cycle_id = p_cycle_id and is_current for update;
  if not found then raise exception 'Current closing snapshot not found'; end if;

  update public.billing_cycles set status = 'open' where id = p_cycle_id;
  update public.billing_cycles next_cycle
  set opening_balance = coalesce(closing_row.next_opening_before, 0)
  where next_cycle.starts_on = cycle_row.ends_on + 1;
  update public.cycle_closings
  set is_current = false, reopened_at = now(), reopened_by = auth.uid()
  where id = closing_row.id;
end;
$$;

revoke all on function public.is_valid_order_item_snapshot(jsonb) from public, anon;
grant execute on function public.is_valid_order_item_snapshot(jsonb) to authenticated;
revoke all on function public.create_order_with_snapshot(date, text, bigint, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_order_with_snapshot(date, text, bigint, text, jsonb)
  to authenticated;
revoke all on function public.reopen_billing_cycle(uuid) from public, anon, authenticated;
grant execute on function public.reopen_billing_cycle(uuid) to authenticated;

-- Orders must go through the Admin-only atomic RPC so cycle and order creation
-- cannot split across requests. Revoke every previously granted insert column.
revoke insert (placed_at, description, amount, billing_cycle_id, notes, shopee_order_url, item_snapshot)
  on table public.orders from public, anon, authenticated;
