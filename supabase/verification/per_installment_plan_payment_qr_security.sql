-- Run after 20261202110000_per_installment_plan_payment_qr.sql.
-- Read-only catalog/ACL checks; no business data or hosted settings are changed.
do $$
declare
  update_function regprocedure := 'public.update_installment_plan_qr(uuid,text)'::regprocedure;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'installment_plans'
      and column_name = 'payment_qr_image_path' and is_nullable = 'YES'
  ) then
    raise exception 'Each installment plan must have an optional payment QR path';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'installment_plans'
      and column_name = 'payment_qr_updated_by'
  ) then
    raise exception 'Per-plan QR update audit identity is missing';
  end if;
  if not exists (
    select 1 from pg_index i
    where i.indexrelid = 'public.installment_plans_payment_qr_image_path_key'::regclass
      and i.indisunique and pg_get_expr(i.indpred, i.indrelid) is not null
  ) then
    raise exception 'A QR image path must be assigned to at most one installment plan';
  end if;
  if not has_table_privilege('authenticated', 'public.installment_summary', 'SELECT') then
    raise exception 'authenticated users must be able to read the installment summary';
  end if;
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'installment_plans' and c.relrowsecurity
  ) then
    raise exception 'installment_plans must remain protected by RLS';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'installment_plans'
      and policyname = 'read plans' and roles = array['authenticated']::name[]
  ) then
    raise exception 'installment plan reads must remain limited to authenticated users';
  end if;
  if has_any_column_privilege('authenticated', 'public.installment_plans', 'UPDATE') then
    raise exception 'authenticated users must not directly update installment plan QR fields';
  end if;
  if has_function_privilege('anon', update_function, 'EXECUTE') then
    raise exception 'per-plan QR RPC must not be executable by anon or PUBLIC';
  end if;
  if not has_function_privilege('authenticated', update_function, 'EXECUTE') then
    raise exception 'authenticated must be able to call the Admin-guarded per-plan QR RPC';
  end if;
  if not exists (
    select 1 from pg_proc p
    where p.oid = update_function and p.prosecdef
      and coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=pg_catalog, public, storage%'
  ) then
    raise exception 'per-plan QR RPC must be SECURITY DEFINER with a restricted search_path';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'admins upload payment QR'
      and cmd = 'INSERT' and coalesce(with_check, '') ilike '%is_admin%'
  ) then
    raise exception 'payment QR upload policy must remain Admin-only';
  end if;
  if exists (
    select 1 from storage.buckets where id = 'payment-qr' and public
  ) or not exists (
    select 1 from storage.buckets where id = 'payment-qr' and not public
  ) then
    raise exception 'payment-qr bucket must remain private';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'payment_settings'
      and column_name = 'installment_qr_image_path'
  ) then
    raise exception 'legacy singleton installment QR setting must be preserved';
  end if;
end;
$$;
