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
-- Keep the deployed Admin UI's direct cycle INSERT during Stage 1/2. Stage 3
-- revokes it only after the RPC-based Add Order UI is deployed and verified.
