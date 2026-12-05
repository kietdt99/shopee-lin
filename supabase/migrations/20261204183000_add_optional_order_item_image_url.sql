-- Add an optional direct Shopee CDN URL to each item snapshot. Image bytes are
-- never copied into Supabase Storage. Preserve existing version-1 snapshots.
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
  schema_version text;
  quantity_text text;
  quantity_value bigint;
  image_url_value text;
begin
  if p_snapshot is null or jsonb_typeof(p_snapshot) <> 'object'
     or (select count(*) from jsonb_object_keys(p_snapshot)) <> 2
     or not (p_snapshot ? 'schemaVersion')
     or not (p_snapshot ? 'items') then
    return false;
  end if;

  if jsonb_typeof(p_snapshot -> 'schemaVersion') <> 'number'
     or (p_snapshot ->> 'schemaVersion') not in ('1', '2')
     or jsonb_typeof(p_snapshot -> 'items') <> 'array'
     or jsonb_array_length(p_snapshot -> 'items') = 0 then
    return false;
  end if;
  schema_version := p_snapshot ->> 'schemaVersion';

  for item_value in
    select entry.value from jsonb_array_elements(p_snapshot -> 'items') as entry(value)
  loop
    if jsonb_typeof(item_value) <> 'object'
       or not (item_value ? 'name')
       or not (item_value ? 'variant')
       or not (item_value ? 'quantity')
       or jsonb_typeof(item_value -> 'name') <> 'string'
       or jsonb_typeof(item_value -> 'variant') not in ('string', 'null')
       or jsonb_typeof(item_value -> 'quantity') <> 'number' then
      return false;
    end if;

    if schema_version = '1' then
      if (select count(*) from jsonb_object_keys(item_value)) <> 3 then
        return false;
      end if;
    else
      if (select count(*) from jsonb_object_keys(item_value)) = 4
         and not (item_value ? 'image_url') then
        return false;
      end if;
      if (select count(*) from jsonb_object_keys(item_value)) not in (3, 4) then
        return false;
      end if;
      if item_value ? 'image_url' then
        if jsonb_typeof(item_value -> 'image_url') <> 'string' then
          return false;
        end if;
        image_url_value := item_value ->> 'image_url';
        -- Exact HTTPS host only; prohibit credentials, ports, query/fragment,
        -- whitespace, and empty paths. This is validation only; never fetch here.
        if image_url_value !~ '^https://down-vn[.]img[.]susercontent[.]com/[^/?#[:space:]]+(/[^?#[:space:]]*)?$' then
          return false;
        end if;
      end if;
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

revoke all on function public.is_valid_order_item_snapshot(jsonb) from public, anon;
grant execute on function public.is_valid_order_item_snapshot(jsonb) to authenticated;
