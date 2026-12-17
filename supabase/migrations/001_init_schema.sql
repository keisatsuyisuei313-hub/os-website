create extension if not exists pgcrypto with schema extensions;

create type public.profile_role as enum ('user', 'admin');
create type public.hero_mode as enum ('manual', 'random', 'popular');
create type public.home_layout as enum ('grid', 'category');
create type public.stock_display_mode as enum ('exact', 'status');
create type public.order_status as enum ('pending', 'confirmed', 'cancelled');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  role public.profile_role not null default 'user',
  saved_product_ids uuid[] not null default '{}',
  created_at timestamptz not null default now()
);

create table public.admin_email_allowlist (
  email text primary key check (email = lower(btrim(email))),
  created_at timestamptz not null default now()
);

create table public.store_settings (
  id uuid primary key default gen_random_uuid(),
  store_name text not null default 'My Shop',
  logo_url text,
  accent_color text not null default '#2563eb',
  hero_mode public.hero_mode not null default 'manual',
  home_layout public.home_layout not null default 'grid',
  stock_display_mode public.stock_display_mode not null default 'status',
  payment_options jsonb not null default '[]'::jsonb
    check (jsonb_typeof(payment_options) = 'array'),
  cod_note text,
  admin_telegram_username text,
  updated_at timestamptz not null default now()
);

create unique index store_settings_singleton_idx
  on public.store_settings ((true));

create table public.products (
  id uuid primary key default gen_random_uuid(),
  item_code text not null unique,
  name text not null,
  description text not null default '',
  price numeric(12, 2) not null check (price >= 0),
  category text not null default 'Other',
  is_preorder boolean not null default false,
  preorder_note text,
  is_hero boolean not null default false,
  hero_order integer not null default 0,
  view_count integer not null default 0 check (view_count >= 0),
  sold_count integer not null default 0 check (sold_count >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  color_name text not null,
  color_hex text,
  stock_qty integer not null default 0 check (stock_qty >= 0),
  images text[] not null default '{}'
    check (cardinality(images) <= 4),
  created_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_code text not null unique default (
    'ORD-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))
  ),
  user_id uuid not null references public.profiles (id) on delete restrict,
  product_id uuid references public.products (id) on delete set null,
  variant_id uuid references public.product_variants (id) on delete set null,
  payment_method text not null,
  status public.order_status not null default 'pending',
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);

create index products_active_category_idx
  on public.products (category, created_at desc) where is_active;
create index products_hero_idx
  on public.products (hero_order) where is_hero and is_active;
create index product_variants_product_idx
  on public.product_variants (product_id);
create index orders_user_created_idx
  on public.orders (user_id, created_at desc);
create index orders_status_created_idx
  on public.orders (status, created_at desc);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger store_settings_set_updated_at
before update on public.store_settings
for each row execute function public.set_updated_at();

create function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  normalized_email text := lower(btrim(coalesce(new.email, '')));
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    normalized_email,
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    case
      when exists (
        select 1
        from public.admin_email_allowlist allowlist
        where allowlist.email = normalized_email
      ) then 'admin'::public.profile_role
      else 'user'::public.profile_role
    end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.create_profile_for_new_user();

create function public.promote_admin_by_email(target_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  normalized_email text := lower(btrim(coalesce(target_email, '')));
begin
  if normalized_email = '' then
    raise exception 'An admin email is required';
  end if;

  insert into public.admin_email_allowlist (email)
  values (normalized_email)
  on conflict (email) do nothing;

  update public.profiles
  set role = 'admin'::public.profile_role
  where email = normalized_email;
end;
$$;

revoke all on function public.promote_admin_by_email(text) from public, anon, authenticated;

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'::public.profile_role
  );
$$;

create function public.prevent_profile_privilege_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (
    new.role is distinct from old.role
    or new.email is distinct from old.email
  )
    and (select auth.uid()) is not null
    and coalesce((select auth.role()), '') <> 'service_role'
  then
    raise exception 'Profile email and role cannot be changed by this request';
  end if;
  return new;
end;
$$;

create trigger profiles_prevent_privilege_changes
before update of role, email on public.profiles
for each row execute function public.prevent_profile_privilege_changes();

create function public.increment_product_view(product_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.products
  set view_count = view_count + 1
  where id = product_id and is_active;
end;
$$;

create function public.apply_order_status_change()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  product_is_preorder boolean;
begin
  if new.status = old.status then
    return new;
  end if;

  if new.status = 'confirmed' then
    if new.product_id is null or new.variant_id is null then
      raise exception 'An order needs an existing product and variant to be confirmed';
    end if;

    select is_preorder
    into product_is_preorder
    from public.products
    where id = new.product_id
    for update;

    if not found then
      raise exception 'The ordered product no longer exists';
    end if;

    if not product_is_preorder then
      update public.product_variants
      set stock_qty = stock_qty - 1
      where id = new.variant_id
        and product_id = new.product_id
        and stock_qty > 0;

      if not found then
        raise exception 'The selected variant is out of stock';
      end if;
    elsif not exists (
      select 1 from public.product_variants
      where id = new.variant_id and product_id = new.product_id
    ) then
      raise exception 'The selected variant does not belong to this product';
    end if;

    update public.products
    set sold_count = sold_count + 1
    where id = new.product_id;
    new.confirmed_at := coalesce(new.confirmed_at, now());
  elsif old.status = 'confirmed' then
    if old.product_id is not null then
      update public.products
      set sold_count = greatest(sold_count - 1, 0)
      where id = old.product_id;

      if old.variant_id is not null then
        select is_preorder
        into product_is_preorder
        from public.products
        where id = old.product_id;

        if found and not product_is_preorder then
          update public.product_variants
          set stock_qty = stock_qty + 1
          where id = old.variant_id and product_id = old.product_id;
        end if;
      end if;
    end if;
    if new.status <> 'confirmed' then
      new.confirmed_at := null;
    end if;
  end if;

  return new;
end;
$$;

create trigger orders_apply_status_change
before update of status on public.orders
for each row execute function public.apply_order_status_change();

alter table public.profiles enable row level security;
alter table public.admin_email_allowlist enable row level security;
alter table public.store_settings enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.orders enable row level security;

create policy "Profiles are visible to their owner or admins"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
create policy "Users can update their own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "Store settings are public to read"
  on public.store_settings for select to anon, authenticated
  using (true);
create policy "Admins can manage store settings"
  on public.store_settings for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Active products are public to read"
  on public.products for select to anon, authenticated
  using (is_active or (select public.is_admin()));
create policy "Admins can manage products"
  on public.products for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Variants of active products are public to read"
  on public.product_variants for select to anon, authenticated
  using (
    exists (
      select 1 from public.products
      where products.id = product_variants.product_id
        and (products.is_active or (select public.is_admin()))
    )
  );
create policy "Admins can manage product variants"
  on public.product_variants for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Users can read their own orders and admins can read all"
  on public.orders for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "Users can create their own pending orders"
  on public.orders for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and exists (
      select 1 from public.products
      where products.id = orders.product_id and products.is_active
    )
    and exists (
      select 1 from public.product_variants
      where product_variants.id = orders.variant_id
        and product_variants.product_id = orders.product_id
    )
  );
create policy "Admins can update orders"
  on public.orders for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
