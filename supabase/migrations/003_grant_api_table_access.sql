grant usage on schema public to anon, authenticated;

grant select on public.store_settings, public.products, public.product_variants
  to anon, authenticated;

grant select, update on public.profiles to authenticated;

grant insert, update, delete on public.store_settings, public.products, public.product_variants
  to authenticated;

grant select, insert, update on public.orders to authenticated;
