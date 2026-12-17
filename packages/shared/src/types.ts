export type Profile = {
  id: string;
  email: string;
  full_name: string | null;
  phone_number: string | null;
  delivery_address: string | null;
  role: "user" | "admin";
  saved_product_ids: string[];
};

export type PaymentOption = {
  id: string;
  label: string;
  instructions?: string;
};

export type CurrencyUnit = "MMK" | "USD" | "THB" | "SGD" | "MYR" | "JPY" | "CNY" | "EUR" | "GBP";

export type StoreSettings = {
  id: string;
  store_name: string;
  logo_url: string | null;
  accent_color: string;
  currency_unit: CurrencyUnit;
  theme_preset: "linen" | "sage" | "rose";
  font_preset: "classic" | "modern" | "editorial";
  allow_dark_mode: boolean;
  dark_theme_preset: "midnight" | "forest" | "plum";
  hero_mode: "manual" | "random" | "popular";
  home_layout: "grid" | "category";
  payment_options: unknown;
  cod_note: string | null;
  admin_telegram_username: string | null;
};

export type ProductVariant = {
  id: string;
  product_id: string;
  color_name: string;
  color_hex: string | null;
  is_in_stock: boolean;
  images: string[];
  created_at: string;
};

export type Product = {
  id: string;
  item_code: string;
  main_image: string | null;
  name: string;
  description: string;
  price: number;
  category: string;
  is_preorder: boolean;
  preorder_note: string | null;
  is_hero: boolean;
  hero_order: number;
  view_count: number;
  sold_count: number;
  is_active: boolean;
  created_at: string;
  variants: ProductVariant[];
};

export type Order = {
  id: string;
  order_code: string;
  user_id: string;
  product_id: string | null;
  variant_id: string | null;
  payment_method: string;
  customer_name: string | null;
  phone_number: string | null;
  delivery_address: string | null;
  status: "pending" | "confirmed" | "cancelled";
  created_at: string;
  confirmed_at: string | null;
  products?: { name: string; item_code: string } | null;
  product_variants?: { color_name: string; images?: string[] } | null;
  profiles?: { email: string; full_name: string | null; phone_number?: string | null; delivery_address?: string | null } | null;
};
