alter table public.product_variants
  add column is_in_stock boolean not null default false;

update public.product_variants as variants
set is_in_stock = variants.stock_qty > 0
  or exists (
    select 1
    from public.products as products
    where products.id = variants.product_id
      and products.is_preorder
  );

create or replace function public.apply_order_status_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = old.status then
    return new;
  end if;

  if new.status = 'confirmed' then
    if new.product_id is null or new.variant_id is null then
      raise exception 'An order needs an existing product and variant to be confirmed';
    end if;

    perform 1
    from public.products
    where id = new.product_id
    for update;

    if not found then
      raise exception 'The ordered product no longer exists';
    end if;

    perform 1
    from public.product_variants
    where id = new.variant_id
      and product_id = new.product_id
      and is_in_stock
    for update;

    if not found then
      raise exception 'The selected variant is out of stock or does not belong to this product';
    end if;

    update public.products
    set sold_count = sold_count + 1
    where id = new.product_id;
    new.confirmed_at := coalesce(new.confirmed_at, pg_catalog.now());
  elsif old.status = 'confirmed' then
    if old.product_id is not null then
      update public.products
      set sold_count = greatest(sold_count - 1, 0)
      where id = old.product_id;
    end if;

    if new.status <> 'confirmed' then
      new.confirmed_at := null;
    end if;
  end if;

  return new;
end;
$$;

alter table public.product_variants
  drop column stock_qty;

alter table public.store_settings
  drop column stock_display_mode;

drop type public.stock_display_mode;

notify pgrst, 'reload schema';
