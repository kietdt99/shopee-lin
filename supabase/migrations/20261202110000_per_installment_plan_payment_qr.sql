-- Give every installment liability its own private payment QR image.
-- The legacy singleton installment QR setting is intentionally preserved; no
-- existing QR is assigned to a plan because its intended plan is not encoded.
alter table public.installment_plans
  add column if not exists payment_qr_image_path text,
  add column if not exists payment_qr_updated_at timestamptz,
  add column if not exists payment_qr_updated_by uuid references auth.users(id) on delete restrict;

do $$
declare
  duplicate_group_count bigint;
  duplicate_plan_ids text;
begin
  select count(*), string_agg(plan_ids, '; ' order by plan_ids)
  into duplicate_group_count, duplicate_plan_ids
  from (
    select payment_qr_image_path,
           string_agg(id::text, ', ' order by id) as plan_ids
    from public.installment_plans
    where payment_qr_image_path is not null
    group by payment_qr_image_path
    having count(*) > 1
  ) duplicate_paths;
  if duplicate_group_count > 0 then
    raise exception 'Cannot enforce one QR per plan: % duplicate QR path group(s), plan IDs: %',
      duplicate_group_count, duplicate_plan_ids;
  end if;
end;
$$;

create unique index if not exists installment_plans_payment_qr_image_path_key
  on public.installment_plans(payment_qr_image_path)
  where payment_qr_image_path is not null;

create or replace view public.installment_summary with (security_invoker = true) as
select p.id, p.name, p.total_amount, coalesce(sum(ip.amount), 0)::bigint as total_paid,
       p.payment_qr_image_path
from public.installment_plans p
left join public.installment_payments ip on ip.plan_id = p.id
group by p.id;

create or replace function public.update_installment_plan_qr(p_plan_id uuid, p_qr_image_path text)
returns void language plpgsql security definer set search_path = pg_catalog, public, storage as $$
declare
  plan_updated boolean;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'Only an authenticated admin can update an installment plan QR';
  end if;
  if p_plan_id is null then
    raise exception 'An installment plan is required';
  end if;
  if p_qr_image_path is null
     or p_qr_image_path !~ ('^' || auth.uid()::text || '/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$') then
    raise exception 'Installment plan QR image path is invalid';
  end if;
  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'payment-qr'
      and o.name = p_qr_image_path
      and (storage.foldername(o.name))[1] = auth.uid()::text
  ) then
    raise exception 'Installment plan QR image upload was not found';
  end if;
  if exists (
    select 1 from public.installment_plans p
    where p.payment_qr_image_path = p_qr_image_path and p.id <> p_plan_id
  ) then
    raise exception 'This QR image is already assigned to another installment plan';
  end if;

  begin
    update public.installment_plans
    set payment_qr_image_path = p_qr_image_path,
        payment_qr_updated_at = now(),
        payment_qr_updated_by = auth.uid()
    where id = p_plan_id;
    plan_updated := found;
  exception when unique_violation then
    raise exception 'This QR image is already assigned to another installment plan'
      using errcode = '23505';
  end;
  if not plan_updated then
    raise exception 'Installment plan not found';
  end if;
end;
$$;
revoke all on function public.update_installment_plan_qr(uuid, text) from public, anon;
grant execute on function public.update_installment_plan_qr(uuid, text) to authenticated;
