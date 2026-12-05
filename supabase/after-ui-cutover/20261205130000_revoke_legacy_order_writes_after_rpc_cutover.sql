-- APPLY ONLY AFTER the RPC-based frontend is deployed, refreshed, and verified.
-- Keep this file outside supabase/migrations during Stage 1 so `supabase db push`
-- cannot revoke the current production UI's direct-write permissions prematurely.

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
  if to_regprocedure('public.update_order(uuid,date,text,bigint,uuid,text,text)') is not null then
    execute 'revoke all on function public.update_order(uuid,date,text,bigint,uuid,text,text) from public, anon, authenticated';
  end if;
end;
$$;

-- New Add/Edit Order UI writes through the Admin-guarded RPCs only.
revoke insert (placed_at, description, amount, billing_cycle_id, notes, shopee_order_url, item_snapshot, request_idempotency_key, create_request_payload)
  on table public.orders from public, anon, authenticated;
revoke insert on table public.orders from public, anon, authenticated;
revoke insert (label, starts_on, ends_on)
  on table public.billing_cycles from public, anon, authenticated;
revoke insert on table public.billing_cycles from public, anon, authenticated;