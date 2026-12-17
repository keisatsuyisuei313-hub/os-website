insert into public.store_settings (
  store_name,
  accent_color,
  hero_mode,
  home_layout,
  payment_options,
  cod_note,
  admin_telegram_username
)
select
  'My Shop',
  '#2563eb',
  'manual',
  'grid',
  '[{"id":"cod","label":"Cash on Delivery"},{"id":"kpay","label":"KPay"},{"id":"wave","label":"Wave Pay"},{"id":"mmqr","label":"MMQR"}]'::jsonb,
  'Contact the shop to confirm any deposit required for cash on delivery.',
  null
where not exists (select 1 from public.store_settings);

insert into public.products (
  item_code, name, description, price, category, is_preorder, is_hero, hero_order
)
values
  ('DEMO-001', 'Everyday Tote', 'A lightweight everyday carry bag.', 12000, 'Accessories', false, true, 1),
  ('DEMO-002', 'Classic Tee', 'A comfortable cotton t-shirt. Replace this sample before launch.', 18000, 'Clothing', true, false, 0)
on conflict (item_code) do nothing;

insert into public.product_variants (
  product_id, color_name, color_hex, is_in_stock, images
)
select products.id, variants.color_name, variants.color_hex, variants.is_in_stock, '{}'::text[]
from (values
  ('DEMO-001', 'Natural', '#d7c3a3', true),
  ('DEMO-001', 'Black', '#222222', true),
  ('DEMO-002', 'White', '#f5f5f5', true)
) as variants(item_code, color_name, color_hex, is_in_stock)
join public.products on products.item_code = variants.item_code
where not exists (
  select 1
  from public.product_variants existing
  where existing.product_id = products.id and existing.color_name = variants.color_name
);

-- Promote the first shop administrator after their account exists:
-- select public.promote_admin_by_email('owner@example.com');
