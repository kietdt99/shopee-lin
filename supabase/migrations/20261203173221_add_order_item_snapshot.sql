-- Add a nullable, strictly validated item snapshot. Existing history remains
-- NULL and no order date, cycle, amount, payment, or closing snapshot changes.
create or replace function public.is_valid_order_item_snapshot(p_snapshot jsonb)
returns boolean
language plpgsql
immutable
set search_path = pg_catalog
as $$
declare
  item_value jsonb;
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
       or btrim(item_value ->> 'name') = ''
       or jsonb_typeof(item_value -> 'variant') not in ('string', 'null')
       or jsonb_typeof(item_value -> 'quantity') <> 'number' then
      return false;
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

alter table public.orders add column if not exists item_snapshot jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'orders_item_snapshot_valid'
      and conrelid = 'public.orders'::regclass
  ) then
    alter table public.orders
      add constraint orders_item_snapshot_valid
      check (item_snapshot is null or public.is_valid_order_item_snapshot(item_snapshot));
  end if;
end;
$$;

-- Order creation is performed through Admin-guarded atomic RPCs. Never expose
-- direct INSERT to authenticated clients, even temporarily in the migration chain.
revoke insert (placed_at, description, amount, billing_cycle_id, notes, shopee_order_url, item_snapshot)
  on table public.orders from public, anon, authenticated;
revoke insert on table public.orders from public, anon, authenticated;
revoke all on function public.is_valid_order_item_snapshot(jsonb) from public, anon;
grant execute on function public.is_valid_order_item_snapshot(jsonb) to authenticated;
