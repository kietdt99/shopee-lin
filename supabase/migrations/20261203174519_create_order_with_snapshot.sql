-- Atomically create the canonical open cycle (using existing defaults) and
-- the order, so a failed order insert cannot commit an orphan cycle.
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
  cycle_row public.billing_cycles%rowtype;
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
  -- Serialize Admin REST cycle inserts that do not use the advisory lock.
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
      begin
        insert into public.billing_cycles (label, starts_on, ends_on)
        values (cycle_label, cycle_start, cycle_end)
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

  return jsonb_build_object(
    'order', to_jsonb(order_row),
    'cycle', to_jsonb(cycle_row)
  );
end;
$$;

revoke all on function public.create_order_with_snapshot(date, text, bigint, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_order_with_snapshot(date, text, bigint, text, jsonb)
  to authenticated;
