import type { Product, ProductVariant, StoreSettings, PaymentOption } from "./types";

export const HERO_PRODUCT_LIMIT = 5;
export const PRODUCT_IMAGE_LIMIT = 1;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_IMAGE_DIMENSION = 1600;
export const WEBP_IMAGE_QUALITY = 0.8;

export function formatMoney(value: number, unit: StoreSettings["currency_unit"] = "MMK"): string {
  return `${Number(value).toLocaleString()} ${unit}`;
}

export function getPaymentOptions(value: unknown): PaymentOption[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry, index) => {
    if (typeof entry === "string" && entry.trim()) {
      return [{ id: entry.toLowerCase(), label: entry }];
    }
    if (typeof entry !== "object" || entry === null) return [];
    const option = entry as Record<string, unknown>;
    if (typeof option.label !== "string" || !option.label.trim()) return [];
    return [{
      id: typeof option.id === "string" ? option.id : `method-${index}`,
      label: option.label,
      instructions: typeof option.instructions === "string"
        ? option.instructions
        : undefined,
    }];
  });
}

export function isAnyVariantInStock(variants: ProductVariant[]): boolean {
  return variants.some((variant) => variant.is_in_stock);
}

export function getStockLabel(isInStock: boolean): string {
  return isInStock ? "In Stock" : "Out of Stock";
}

export function getPublicImageUrl(
  value: string | null | undefined,
  supabaseUrl?: string,
): string | null {
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  if (!supabaseUrl) return null;
  return `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/shop-images/${value
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
}

export function getStorageObjectPaths(
  values: Array<string | null | undefined>,
  supabaseUrl?: string,
): string[] {
  return values.flatMap((value) => {
    if (!value) return [];
    let path = value;
    if (/^https?:\/\//i.test(value)) {
      if (!supabaseUrl) return [];
      let image: URL;
      let base: URL;
      try {
        image = new URL(value);
        base = new URL(supabaseUrl);
      } catch {
        return [];
      }
      const prefix = `${base.pathname.replace(/\/+$/, "")}/storage/v1/object/public/shop-images/`;
      if (image.origin !== base.origin || !image.pathname.startsWith(prefix)) return [];
      try {
        path = decodeURIComponent(image.pathname.slice(prefix.length));
      } catch {
        return [];
      }
    }
    if (
      path.startsWith("/") ||
      path.includes("\\") ||
      path.length > 1024 ||
      !(path.startsWith("products/") || path.startsWith("store/logos/")) ||
      path.split("/").some((part) => !part || part === "." || part === "..")
    ) return [];
    return [path];
  });
}

export function groupProductsByCategory(products: Product[]): Array<[string, Product[]]> {
  const groups = new Map<string, Product[]>();
  for (const product of products) {
    groups.set(product.category, [...(groups.get(product.category) ?? []), product]);
  }
  return [...groups.entries()];
}
