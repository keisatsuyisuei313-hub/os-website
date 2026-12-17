alter table public.orders
  add column cancelled_at timestamptz;

update public.orders
set cancelled_at = created_at
where status = 'cancelled'
  and cancelled_at is null;

create index orders_cancelled_cleanup_idx
  on public.orders (cancelled_at)
  where status = 'cancelled';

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
    new.cancelled_at := null;
  elsif new.status = 'cancelled' then
    new.cancelled_at := coalesce(new.cancelled_at, pg_catalog.now());
    if old.status = 'confirmed' and old.product_id is not null then
      update public.products
      set sold_count = greatest(sold_count - 1, 0)
      where id = old.product_id;
    end if;
    if old.status = 'confirmed' then
      new.confirmed_at := null;
    end if;
  elsif old.status = 'confirmed' then
    if old.product_id is not null then
      update public.products
      set sold_count = greatest(sold_count - 1, 0)
      where id = old.product_id;
    end if;
    new.confirmed_at := null;
  end if;

  if new.status <> 'cancelled' then
    new.cancelled_at := null;
  end if;

  return new;
end;
$$;

create or replace function public.delete_expired_cancelled_orders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted_count integer;
begin
  delete from public.orders
  where status = 'cancelled'
    and cancelled_at is not null
    and cancelled_at < pg_catalog.now() - interval '3 days';

  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke execute on function public.delete_expired_cancelled_orders() from public, anon, authenticated;
grant execute on function public.delete_expired_cancelled_orders() to postgres;

do $$
begin
  if exists (
    select 1
    from cron.job
    where jobname = 'delete-expired-cancelled-orders'
  ) then
    perform cron.unschedule('delete-expired-cancelled-orders');
  end if;
end;
$$;

select cron.schedule(
  'delete-expired-cancelled-orders',
  '30 3 * * *',
  $$select public.delete_expired_cancelled_orders();$$
);
