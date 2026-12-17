import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
} from "react";
import { useSearchParams } from "react-router-dom";
import { PRODUCT_IMAGE_LIMIT } from "@small-shop/shared";
import { ImagePicker } from "../components/ImagePicker";
import { deleteStorageImages, productImage, storageObjectPaths, uploadImage } from "../lib/images";
import { useStore } from "../lib/store";
import { getSupabase } from "../lib/supabase";
import { getPaymentOptions, type Order, type PaymentOption, type Product, type ProductVariant, type StoreSettings } from "../lib/types";

type AdminTab = "products" | "orders" | "prefixes" | "settings" | "analytics" | "appearance";
type ProductVisibilityFilter = "all" | "live" | "hidden";
type OrderStatusFilter = "all" | Order["status"];
type ItemCodePrefix = {
  prefix: string;
  long_word: string;
};
type VariantDraft = {
  id?: string;
  color_name: string;
  color_hex: string;
  is_in_stock: boolean;
  images: string[];
};

const emptyProduct = (): Omit<Product, "variants"> => ({
  id: "",
  item_code: "",
  main_image: null,
  name: "",
  description: "",
  price: 0,
  category: "",
  is_preorder: false,
  preorder_note: "",
  is_hero: false,
  hero_order: 0,
  view_count: 0,
  sold_count: 0,
  is_active: true,
  created_at: "",
});

function variantsToDrafts(variants: ProductVariant[]): VariantDraft[] {
  return variants.map((variant) => ({
    id: variant.id,
    color_name: variant.color_name,
    color_hex: variant.color_hex ?? "#d9d4c9",
    is_in_stock: variant.is_in_stock,
    images: [...variant.images],
  }));
}

function nextItemCode(prefix: string, itemCodes: string[]): string {
  const marker = `${prefix}-`;
  const suffixes = itemCodes
    .filter((itemCode) => itemCode.startsWith(marker))
    .map((itemCode) => itemCode.slice(marker.length))
    .filter((suffix) => /^\d+$/.test(suffix));
  const highestNumber = suffixes.reduce((highest, suffix) => Math.max(highest, Number(suffix)), 0);
  const nextNumber = highestNumber + 1;
  if (!Number.isSafeInteger(nextNumber)) {
    throw new Error("No more numeric item-code values are available for this prefix.");
  }
  const width = suffixes.reduce(
    (current, suffix) => Math.max(current, suffix.length),
    Math.max(3, String(nextNumber).length),
  );
  return `${marker}${String(nextNumber).padStart(width, "0")}`;
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function pendingOrderExpiry(createdAt: string): string {
  const expiresAt = Date.parse(createdAt) + 24 * 60 * 60 * 1000;
  if (!Number.isFinite(expiresAt)) return "Expiry time unavailable";
  const formattedExpiry = new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(expiresAt);
  const timing = expiresAt <= Date.now()
    ? "Eligible for auto-cancellation since"
    : "Eligible for auto-cancellation after";
  return `${timing} ${formattedExpiry} (your local time)`;
}

export function AdminPage() {
  const { profile, settings: storeSettings, refreshCatalog } = useStore();
  const [searchParams] = useSearchParams();
  const linkedOrderCode = searchParams.get("order")?.trim() ?? "";
  const [tab, setTab] = useState<AdminTab>("products");
  const [adminProducts, setAdminProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [itemCodePrefixes, setItemCodePrefixes] = useState<ItemCodePrefix[]>([]);
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [originalLogo, setOriginalLogo] = useState<string | null>(null);
  const [originalMainImage, setOriginalMainImage] = useState<string | null>(null);
  const [paymentOptions, setPaymentOptions] = useState<PaymentOption[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editingProduct, setEditingProduct] = useState<Omit<Product, "variants"> | null>(null);
  const [editingPrefix, setEditingPrefix] = useState<ItemCodePrefix | null>(null);
  const [originalPrefix, setOriginalPrefix] = useState<string | null>(null);
  const [selectedItemPrefix, setSelectedItemPrefix] = useState("");
  const [originalVariants, setOriginalVariants] = useState<ProductVariant[]>([]);
  const [variantDrafts, setVariantDrafts] = useState<VariantDraft[]>([]);
  const [newUploads, setNewUploads] = useState<string[]>([]);
  const [productSearch, setProductSearch] = useState("");
  const [productVisibility, setProductVisibility] = useState<ProductVisibilityFilter>("all");
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatus, setOrderStatus] = useState<OrderStatusFilter>("all");

  useEffect(() => {
    if (!linkedOrderCode) return;
    setTab("orders");
    setOrderSearch(linkedOrderCode);
  }, [linkedOrderCode]);

  useEffect(() => {
    if (!settings?.accent_color) return;
    const color = /^#[\da-f]{6}$/i.test(settings.accent_color)
      ? settings.accent_color
      : storeSettings?.accent_color ?? "#2563eb";
    document.documentElement.style.setProperty("--accent", color);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
  }, [settings?.accent_color]);

  useEffect(() => () => {
    if (storeSettings?.accent_color) {
      document.documentElement.style.setProperty("--accent", storeSettings.accent_color);
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", storeSettings.accent_color);
    }
  }, [storeSettings?.accent_color]);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = getSupabase();
      const [productsResult, variantsResult, ordersResult, settingsResult, prefixesResult] = await Promise.all([
        supabase.from("products").select("*").order("created_at", { ascending: false }),
        supabase.from("product_variants").select("*"),
        supabase.from("orders")
          .select("id,order_code,user_id,product_id,variant_id,payment_method,status,created_at,confirmed_at,customer_name,phone_number,delivery_address,products(name,item_code),product_variants(color_name),profiles(email,full_name,phone_number,delivery_address)")
          .order("created_at", { ascending: false }),
        supabase.from("store_settings").select("*").limit(1).maybeSingle(),
        supabase.from("item_code_prefixes").select("*").order("prefix"),
      ]);
      if (productsResult.error) throw productsResult.error;
      if (variantsResult.error) throw variantsResult.error;
      if (ordersResult.error) throw ordersResult.error;
      if (settingsResult.error) throw settingsResult.error;
      if (prefixesResult.error) throw prefixesResult.error;
      const variants = variantsResult.data as ProductVariant[];
      setAdminProducts((productsResult.data ?? []).map((product) => ({
        ...product,
        variants: variants.filter((variant) => variant.product_id === product.id),
      })) as Product[]);
      setOrders((ordersResult.data ?? []) as unknown as Order[]);
      setSettings(settingsResult.data as StoreSettings | null);
      setItemCodePrefixes((prefixesResult.data ?? []) as ItemCodePrefix[]);
      setOriginalLogo(settingsResult.data?.logo_url ?? null);
      setPaymentOptions(getPaymentOptions(settingsResult.data?.payment_options));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load admin data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (profile?.role === "admin") void loadAdminData();
  }, [profile?.role, loadAdminData]);

  const closeEditor = async () => {
    const uploadsToRemove = [...newUploads];
    if (uploadsToRemove.length) {
      try {
        await deleteStorageImages(storageObjectPaths(uploadsToRemove));
      } catch (cleanupError) {
        setError(cleanupError instanceof Error ? cleanupError.message : "Could not clean up uploaded images.");
        return;
      }
    }
    setNewUploads([]);
    setEditingProduct(null);
    setSelectedItemPrefix("");
    setOriginalMainImage(null);
    setVariantDrafts([]);
    setOriginalVariants([]);
    setError(null);
  };

  const openEditor = (product?: Product) => {
    setNewUploads([]);
    setError(null);
    setSelectedItemPrefix("");
    setOriginalMainImage(product?.main_image ?? null);
    setEditingProduct(product ? {
      id: product.id,
      item_code: product.item_code,
      main_image: product.main_image,
      name: product.name,
      description: product.description,
      price: product.price,
      category: product.category,
      is_preorder: product.is_preorder,
      preorder_note: product.preorder_note,
      is_hero: product.is_hero,
      hero_order: product.hero_order,
      view_count: product.view_count,
      sold_count: product.sold_count,
      is_active: product.is_active,
      created_at: product.created_at,
    } : emptyProduct());
    setOriginalVariants(product?.variants ?? []);
    setVariantDrafts(product ? variantsToDrafts(product.variants) : [{
      color_name: "Default",
      color_hex: "#d9d4c9",
      is_in_stock: false,
      images: [],
    }]);
  };

  const saveProduct = async (event: FormEvent) => {
    event.preventDefault();
    if (!editingProduct) return;
    if (!editingProduct.id && !selectedItemPrefix) {
      setError("Choose an item code prefix first.");
      return;
    }
    if (!editingProduct.name.trim() || !editingProduct.item_code.trim() || !editingProduct.category.trim()) {
      setError("Name, item code, and category are required.");
      return;
    }
    if (variantDrafts.some((variant) => !variant.color_name.trim() || variant.images.length > PRODUCT_IMAGE_LIMIT)) {
      setError("Each option needs a name and at most one photo.");
      return;
    }

    setBusy(true);
    setError(null);
    const finalImages = new Set([
      ...(editingProduct.main_image ? [editingProduct.main_image] : []),
      ...variantDrafts.flatMap((variant) => variant.images),
    ]);
    const staleImages = originalVariants.flatMap((variant) => {
      const current = variantDrafts.find((draft) => draft.id === variant.id);
      return current
        ? variant.images.filter((image) => !current.images.includes(image))
        : variant.images;
    });
    if (originalMainImage && originalMainImage !== editingProduct.main_image) {
      staleImages.push(originalMainImage);
    }
    staleImages.push(...newUploads.filter((key) => !finalImages.has(key)));

    try {
      await deleteStorageImages(storageObjectPaths(staleImages));
      const supabase = getSupabase();
      const productValues = {
        item_code: editingProduct.item_code.trim(),
        main_image: editingProduct.main_image,
        name: editingProduct.name.trim(),
        description: editingProduct.description,
        price: Number(editingProduct.price),
        category: editingProduct.category.trim(),
        is_preorder: editingProduct.is_preorder,
        preorder_note: editingProduct.preorder_note || null,
        is_hero: editingProduct.is_hero,
        hero_order: Number(editingProduct.hero_order),
        is_active: editingProduct.is_active,
      };
      let productId = editingProduct.id;
      if (productId) {
        const { error: updateError } = await supabase.from("products")
          .update(productValues).eq("id", productId);
        if (updateError?.code === "23505") throw new Error("ITEM_CODE_DUPLICATE");
        if (updateError) throw updateError;
      } else {
        const { data, error: insertError } = await supabase.from("products")
          .insert(productValues).select("id").single();
        if (insertError?.code === "23505") throw new Error("ITEM_CODE_DUPLICATE");
        if (insertError) throw insertError;
        productId = data.id;
        setEditingProduct((current) => current ? { ...current, id: productId } : current);
      }

      for (const [index, variant] of variantDrafts.entries()) {
        const values = {
          product_id: productId,
          color_name: variant.color_name.trim(),
          color_hex: variant.color_hex || null,
          is_in_stock: variant.is_in_stock,
          images: variant.images,
        };
        if (variant.id) {
          const { error: updateError } = await supabase.from("product_variants")
            .update(values).eq("id", variant.id);
          if (updateError) throw updateError;
        } else {
          const { data, error: insertError } = await supabase.from("product_variants")
            .insert(values).select("id").single();
          if (insertError) throw insertError;
          setVariantDrafts((current) => current.map((draft, draftIndex) =>
            draftIndex === index ? { ...draft, id: data.id } : draft
          ));
        }
      }
      const retainedVariantIds = variantDrafts.flatMap((variant) => variant.id ? [variant.id] : []);
      const removedVariantIds = originalVariants
        .filter((variant) => !retainedVariantIds.includes(variant.id))
        .map((variant) => variant.id);
      if (removedVariantIds.length) {
        const { error: deleteError } = await supabase.from("product_variants")
          .delete().in("id", removedVariantIds);
        if (deleteError) throw deleteError;
      }
      setNewUploads([]);
      setEditingProduct(null);
      setSelectedItemPrefix("");
      setOriginalMainImage(null);
      await Promise.all([loadAdminData(), refreshCatalog()]);
      setNotice("Product saved.");
    } catch (saveError) {
      if (saveError instanceof Error && saveError.message === "ITEM_CODE_DUPLICATE") {
        if (!editingProduct.id && selectedItemPrefix) {
          try {
            const refreshedCode = await getNextItemCode(selectedItemPrefix);
            setEditingProduct((current) => current ? { ...current, item_code: refreshedCode } : current);
            setError("That code was just used. A new code is ready; save again.");
          } catch (codeError) {
            setError(codeError instanceof Error ? codeError.message : "Could not generate another item code.");
          }
        } else {
          setError("That item code is already in use.");
        }
      } else {
        setError(saveError instanceof Error ? saveError.message : "Could not save product.");
      }
    } finally {
      setBusy(false);
    }
  };

  const getNextItemCode = async (prefix: string): Promise<string> => {
    const pattern = `${escapeLikePattern(prefix)}-%`;
    const itemCodes: string[] = [];
    const pageSize = 1000;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error: productsError } = await getSupabase()
        .from("products")
        .select("item_code")
        .like("item_code", pattern)
        .order("item_code")
        .range(offset, offset + pageSize - 1);
      if (productsError) throw productsError;
      const page = data ?? [];
      itemCodes.push(...page.map((product) => product.item_code as string));
      if (page.length < pageSize) break;
    }
    return nextItemCode(prefix, itemCodes);
  };

  const chooseItemPrefix = async (prefix: string) => {
    setSelectedItemPrefix(prefix);
    setEditingProduct((current) => current ? { ...current, item_code: "" } : current);
    setError(null);
    if (!prefix) return;

    setBusy(true);
    try {
      const code = await getNextItemCode(prefix);
      setEditingProduct((current) => current ? { ...current, item_code: code } : current);
    } catch (codeError) {
      setSelectedItemPrefix("");
      setError(codeError instanceof Error ? codeError.message : "Could not generate an item code.");
    } finally {
      setBusy(false);
    }
  };

  const openPrefixEditor = (prefix?: ItemCodePrefix) => {
    setError(null);
    setNotice(null);
    setOriginalPrefix(prefix?.prefix ?? null);
    setEditingPrefix(prefix ? { ...prefix } : { prefix: "", long_word: "" });
  };

  const closePrefixEditor = () => {
    setEditingPrefix(null);
    setOriginalPrefix(null);
  };

  const savePrefix = async (event: FormEvent) => {
    event.preventDefault();
    if (!editingPrefix) return;
    const prefix = editingPrefix.prefix.trim();
    const longWord = editingPrefix.long_word.trim();
    if (!prefix || !longWord) {
      setError("Both prefix and long word are required.");
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const supabase = getSupabase();
      const result = originalPrefix
        ? await supabase.from("item_code_prefixes")
          .update({ prefix, long_word: longWord }).eq("prefix", originalPrefix)
        : await supabase.from("item_code_prefixes").insert({ prefix, long_word: longWord });
      if (result.error?.code === "23505") throw new Error("That prefix is already in use.");
      if (result.error) throw result.error;
      closePrefixEditor();
      await loadAdminData();
      setNotice("Prefix saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save the prefix.");
    } finally {
      setBusy(false);
    }
  };

  const deletePrefix = async (prefix: ItemCodePrefix) => {
    if (!window.confirm(`Delete the “${prefix.prefix}” prefix?`)) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { error: deleteError } = await getSupabase()
        .from("item_code_prefixes").delete().eq("prefix", prefix.prefix);
      if (deleteError) throw deleteError;
      if (originalPrefix === prefix.prefix) closePrefixEditor();
      await loadAdminData();
      setNotice(`${prefix.prefix} prefix deleted.`);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Could not delete the prefix.");
    } finally {
      setBusy(false);
    }
  };

  const deleteProduct = async (product: Product) => {
    if (!window.confirm(`Delete “${product.name}” and its variants?`)) return;
    setBusy(true);
    setError(null);
    try {
      await deleteStorageImages(storageObjectPaths([
        product.main_image,
        ...product.variants.flatMap((variant) => variant.images),
      ]));
      const { error: deleteError } = await getSupabase().from("products").delete().eq("id", product.id);
      if (deleteError) throw deleteError;
      await Promise.all([loadAdminData(), refreshCatalog()]);
      setNotice(`${product.name} deleted.`);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Could not delete product.");
    } finally {
      setBusy(false);
    }
  };

  const saveSettings = async (event: FormEvent) => {
    event.preventDefault();
    if (!settings) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const nextLogo = settings.logo_url;
    try {
      if (paymentOptions.some((option) => !option.id.trim() || !option.label.trim())) {
        throw new Error("Each payment method needs an ID and name.");
      }
      const duplicateIds = new Set<string>();
      const options = paymentOptions.map((option) => {
        const id = option.id.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-|-$/g, "");
        if (!id) throw new Error("Each payment method needs a valid ID.");
        if (duplicateIds.has(id)) throw new Error("Payment method IDs must be unique.");
        duplicateIds.add(id);
        return {
          id,
          label: option.label.trim(),
          ...(option.instructions?.trim() ? { instructions: option.instructions.trim() } : {}),
        };
      });
      const staleLogos = [
        ...(originalLogo && originalLogo !== nextLogo ? [originalLogo] : []),
        ...newUploads.filter((key) => key !== nextLogo),
      ];
      await deleteStorageImages(storageObjectPaths(staleLogos));
      const { error: settingsError } = await getSupabase().from("store_settings")
        .update({
          store_name: settings.store_name.trim(),
          logo_url: nextLogo,
          admin_telegram_username: settings.admin_telegram_username?.replace(/^@/, "").trim() || null,
          currency_unit: settings.currency_unit,
          hero_mode: settings.hero_mode,
          home_layout: settings.home_layout,
          payment_options: options,
          cod_note: settings.cod_note,
        })
        .eq("id", settings.id);
      if (settingsError) throw settingsError;
      setOriginalLogo(nextLogo);
      setNewUploads([]);
      await Promise.all([loadAdminData(), refreshCatalog()]);
      setNotice("Store settings saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save store settings.");
    } finally {
      setBusy(false);
    }
  };

  const saveAppearance = async (event: FormEvent) => {
    event.preventDefault();
    if (!settings) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (!/^#[\da-f]{6}$/i.test(settings.accent_color)) {
        throw new Error("Accent color must be a six-digit hex value.");
      }
      const { error: appearanceError } = await getSupabase().from("store_settings")
        .update({
          accent_color: settings.accent_color,
          theme_preset: settings.theme_preset,
          font_preset: settings.font_preset,
          allow_dark_mode: settings.allow_dark_mode,
          dark_theme_preset: settings.dark_theme_preset,
        })
        .eq("id", settings.id);
      if (appearanceError) throw appearanceError;
      await Promise.all([loadAdminData(), refreshCatalog()]);
      setNotice("Design settings saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save design settings.");
    } finally {
      setBusy(false);
    }
  };

  const updateOrder = async (order: Order, status: Order["status"]) => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: orderError } = await getSupabase().from("orders")
        .update({ status })
        .eq("id", order.id)
        .eq("status", order.status)
        .select("id")
        .maybeSingle();
      if (orderError) throw orderError;
      if (!data) throw new Error("This order changed before the update completed. Refresh and try again.");
      await loadAdminData();
      setNotice(`Order ${order.order_code} marked ${status}.`);
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update order.");
    } finally {
      setBusy(false);
    }
  };

  const topViews = useMemo(() => [...adminProducts]
    .sort((a, b) => b.view_count - a.view_count).slice(0, 5), [adminProducts]);
  const topSales = useMemo(() => [...adminProducts]
    .sort((a, b) => b.sold_count - a.sold_count).slice(0, 5), [adminProducts]);
  const filteredProducts = useMemo(() => {
    const query = productSearch.trim().toLocaleLowerCase();
    return adminProducts.filter((product) => {
      if (productVisibility === "live" && !product.is_active) return false;
      if (productVisibility === "hidden" && product.is_active) return false;
      if (!query) return true;
      return [
        product.name,
        product.item_code,
        product.category,
        ...product.variants.map((variant) => variant.color_name),
      ].join(" ").toLocaleLowerCase().includes(query);
    });
  }, [adminProducts, productSearch, productVisibility]);
  const filteredOrders = useMemo(() => {
    const query = orderSearch.trim().toLocaleLowerCase();
    return orders.filter((order) => {
      if (orderStatus !== "all" && order.status !== orderStatus) return false;
      if (!query) return true;
      return [
        order.order_code,
        order.products?.name,
        order.products?.item_code,
        order.product_variants?.color_name,
        order.customer_name,
        order.profiles?.full_name,
        order.profiles?.email,
        order.user_id,
        order.payment_method,
      ].filter(Boolean).join(" ").toLocaleLowerCase().includes(query);
    });
  }, [orders, orderSearch, orderStatus]);
  const orderCounts = useMemo(() => ({
    pending: orders.filter((order) => order.status === "pending").length,
    confirmed: orders.filter((order) => order.status === "confirmed").length,
    cancelled: orders.filter((order) => order.status === "cancelled").length,
  }), [orders]);

  const uploadLogo = async (file?: File) => {
    if (!file || !settings) return;
    setBusy(true);
    setError(null);
    try {
      const key = await uploadImage(file, "store-logo");
      setNewUploads((current) => [...current, key]);
      setSettings({ ...settings, logo_url: key });
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Could not upload the logo.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="page"><p className="muted">Loading dashboard…</p></div>;

  return (
    <div className="page profile-dashboard admin-page">
      <div className="profile-dashboard-heading admin-heading">
        <div>
          <span className="eyebrow">A simple shop back office</span>
          <h1>Admin dashboard</h1>
          <p className="muted">Welcome, {profile?.full_name || profile?.email}.</p>
        </div>
        <span className="admin-stamp">Small shop, big heart</span>
      </div>

      <div className="profile-dashboard-layout admin-dashboard-layout">
        <aside className="profile-sidebar">
          <div className="profile-sidebar-user">
            <span className="profile-avatar profile-avatar-small" aria-hidden="true">
              {(profile?.full_name || profile?.email || "Admin").trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("")}
            </span>
            <span className="profile-sidebar-identity">
              <strong>{profile?.full_name || "Shop admin"}</strong>
              <span>{profile?.email}</span>
            </span>
          </div>
          <nav className="profile-nav" aria-label="Admin sections">
            {([
              ["products", "Products & stock", adminProducts.length],
              ["orders", "Orders", orders.length],
              ["prefixes", "Item code prefixes", itemCodePrefixes.length],
              ["analytics", "Insights", null],
              ["appearance", "Design & appearance", null],
              ["settings", "Store settings", null],
            ] as const).map(([id, label, count]) => (
              <button
                key={id}
                type="button"
                className={tab === id ? "is-active" : ""}
                aria-current={tab === id ? "page" : undefined}
                onClick={() => setTab(id)}
              >
                <span>{label}</span>
                {count !== null && <span className="profile-nav-count">{count}</span>}
              </button>
            ))}
          </nav>
        </aside>

        <main className="profile-main admin-main">
          {(error || notice) && (
            <div className={error ? "notice notice-error" : "notice notice-success"} role={error ? "alert" : "status"}>
              {error ?? notice}
              <button type="button" className="notice-dismiss" aria-label="Dismiss notification" onClick={() => { setError(null); setNotice(null); }}>×</button>
            </div>
          )}

      {tab === "products" && (
        <section className="admin-panel">
          <div className="section-heading">
            <div><span className="eyebrow">Your catalog</span><h2>Products & stock</h2></div>
            <button type="button" className="button" onClick={() => openEditor()}>+ Add product</button>
          </div>
          {adminProducts.length === 0 ? (
            <p className="empty-inline">No products yet. Add your first product to get started.</p>
          ) : (
            <>
              <div className="admin-list-toolbar">
                <label className="admin-search-field">
                  <span aria-hidden="true">⌕</span>
                  <input
                    type="search"
                    aria-label="Search products"
                    placeholder="Search name, item code, category, option"
                    value={productSearch}
                    onChange={(event) => setProductSearch(event.target.value)}
                  />
                </label>
                <label className="admin-filter-field">
                  <span>Visibility</span>
                  <select value={productVisibility} onChange={(event) => setProductVisibility(event.target.value as ProductVisibilityFilter)}>
                    <option value="all">All products</option>
                    <option value="live">Live</option>
                    <option value="hidden">Hidden</option>
                  </select>
                </label>
                <span className="admin-result-count">{filteredProducts.length} of {adminProducts.length} products</span>
                {(productSearch || productVisibility !== "all") && (
                  <button type="button" className="admin-clear-filters" onClick={() => {
                    setProductSearch("");
                    setProductVisibility("all");
                  }}>Clear filters</button>
                )}
              </div>
              {filteredProducts.length === 0 ? (
                <div className="admin-filter-empty">
                  <strong>No products match those filters.</strong>
                  <span>Try another name, item code, or visibility.</span>
                </div>
              ) : (
                <div className="admin-product-list">
              {filteredProducts.map((product) => (
                <article className="admin-product-row" key={product.id}>
                  <div className="admin-product-photo">
                    {productImage(product)
                      ? (
                        <img
                          src={productImage(product) ?? undefined}
                          alt={product.name}
                          loading="lazy"
                          decoding="async"
                        />
                      )
                      : <span className="admin-product-photo-placeholder" aria-label="No main photo">No photo</span>}
                  </div>
                  <div className="admin-product-title">
                    <div className="admin-product-heading">
                      <strong>{product.name}</strong>
                      <span className={`admin-visibility ${product.is_active ? "is-live" : "is-hidden"}`}>
                        {product.is_active ? "Live" : "Hidden"}
                      </span>
                    </div>
                    <div className="admin-product-meta">
                      <span>{product.item_code}</span>
                      <span>{product.category}</span>
                    </div>
                  </div>
                  <div className="admin-variant-list">
                    {product.variants.map((variant) => (
                      <span
                        className={`admin-variant-status ${variant.is_in_stock ? "" : "is-out"}`}
                        key={variant.id}
                      >
                        <strong>{variant.color_name}</strong>
                        <span aria-hidden="true"> · </span>
                        <span>{variant.is_in_stock ? "In stock" : "Out of stock"}</span>
                      </span>
                    ))}
                    {product.variants.length === 0 && <span className="muted">No options</span>}
                  </div>
                  <div className="admin-row-actions">
                    <button type="button" className="button button-outline button-small" onClick={() => openEditor(product)}>Edit</button>
                    <button type="button" className="text-button text-danger admin-delete-button" onClick={() => void deleteProduct(product)} disabled={busy}>Delete</button>
                  </div>
                </article>
              ))}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {tab === "orders" && (
        <section className="admin-panel">
          <div className="section-heading">
            <div><span className="eyebrow">A little follow-through</span><h2>Orders</h2></div>
            <span className="muted">{orders.length} total</span>
          </div>
          {linkedOrderCode && (
            <p className="notice notice-success" role="status">
              Opened from Telegram for order <strong>{linkedOrderCode}</strong>. Review the order details before confirming.
            </p>
          )}
          {orders.length > 0 && (
            <>
              <div className="admin-order-status-summary" aria-label="Order status counts">
                <span className="is-pending"><strong>{orderCounts.pending}</strong> Pending</span>
                <span className="is-confirmed"><strong>{orderCounts.confirmed}</strong> Confirmed</span>
                <span className="is-cancelled"><strong>{orderCounts.cancelled}</strong> Cancelled</span>
              </div>
              <p className="muted">Pending orders are unconfirmed and become eligible for cancellation 24 hours after creation. The scheduled check runs every 15 minutes.</p>
              <div className="admin-list-toolbar">
                <label className="admin-search-field">
                  <span aria-hidden="true">⌕</span>
                  <input
                    type="search"
                    aria-label="Search orders"
                    placeholder="Search order, product, customer"
                    value={orderSearch}
                    onChange={(event) => setOrderSearch(event.target.value)}
                  />
                </label>
                <label className="admin-filter-field">
                  <span>Status</span>
                  <select value={orderStatus} onChange={(event) => setOrderStatus(event.target.value as OrderStatusFilter)}>
                    <option value="all">All statuses</option>
                    <option value="pending">Pending</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </label>
                <span className="admin-result-count">{filteredOrders.length} of {orders.length} orders</span>
                {(orderSearch || orderStatus !== "all") && (
                  <button type="button" className="admin-clear-filters" onClick={() => {
                    setOrderSearch("");
                    setOrderStatus("all");
                  }}>Clear filters</button>
                )}
              </div>
            </>
          )}
          {orders.length === 0 ? (
            <p className="empty-inline">New orders will show up here.</p>
          ) : filteredOrders.length === 0 ? (
            <div className="admin-filter-empty">
              <strong>No orders match those filters.</strong>
              <span>Try a different search or status.</span>
            </div>
          ) : (
          <div className="order-list admin-order-list">
            {filteredOrders.map((order) => (
              <article className="order-row" key={order.id}>
                <div className="admin-order-summary">
                  <div className="admin-order-product">
                    <strong>{order.products?.name ?? "Product removed"}</strong>
                    <span className="admin-order-code">{order.order_code} · {order.products?.item_code ?? "—"}</span>
                  </div>
                  <div className="admin-order-facts">
                    <span><small>Customer</small>{order.customer_name || order.profiles?.full_name || order.profiles?.email || order.user_id}</span>
                    <span><small>Phone</small>{order.phone_number || order.profiles?.phone_number || "—"}</span>
                    <span><small>Delivery address</small>{order.delivery_address || order.profiles?.delivery_address || "—"}</span>
                    <span><small>Variant</small>{order.product_variants?.color_name ?? "Option removed"}</span>
                    <span><small>Payment</small>{order.payment_method}</span>
                  </div>
                </div>
                <div className="order-meta admin-order-controls">
                  <span className={`status-pill status-${order.status}`} aria-label={`Order status: ${order.status}`}>
                    {order.status}
                  </span>
                  {order.status === "pending" && (
                    <span className="muted">{pendingOrderExpiry(order.created_at)}</span>
                  )}
                  {order.status === "pending" && <button type="button" className="button button-small" disabled={busy} onClick={() => void updateOrder(order, "confirmed")}>Confirm sale</button>}
                  {order.status === "confirmed" && <button type="button" className="button button-outline button-small" disabled={busy} onClick={() => void updateOrder(order, "cancelled")}>Cancel / revert</button>}
                  {order.status === "cancelled" && <button type="button" className="button button-outline button-small" disabled={busy} onClick={() => void updateOrder(order, "pending")}>Reopen</button>}
                </div>
              </article>
            ))}
          </div>
          )}
        </section>
      )}

      {tab === "prefixes" && (
        <section className="admin-panel">
          <div className="section-heading">
            <div>
              <span className="eyebrow">Keep codes organized</span>
              <h2>Item code prefixes</h2>
            </div>
            {!editingPrefix && (
              <button type="button" className="button" onClick={() => openPrefixEditor()}>
                + Add prefix
              </button>
            )}
          </div>
          <p className="muted admin-prefix-help">
            Manage the short prefix and its full word. Product item codes remain unique across the catalog.
          </p>
          {editingPrefix && (
            <form className="admin-prefix-form" onSubmit={(event) => void savePrefix(event)}>
              <label className="field">
                Prefix
                <input
                  autoFocus
                  maxLength={32}
                  value={editingPrefix.prefix}
                  onChange={(event) => setEditingPrefix({ ...editingPrefix, prefix: event.target.value })}
                  placeholder="e.g. TS"
                  required
                />
              </label>
              <label className="field">
                Long word
                <input
                  maxLength={120}
                  value={editingPrefix.long_word}
                  onChange={(event) => setEditingPrefix({ ...editingPrefix, long_word: event.target.value })}
                  placeholder="e.g. T-shirt"
                  required
                />
              </label>
              <div className="admin-prefix-form-actions">
                <button type="button" className="button button-outline" onClick={closePrefixEditor} disabled={busy}>
                  Cancel
                </button>
                <button type="submit" className="button" disabled={busy}>
                  {busy ? "Saving…" : "Save prefix"}
                </button>
              </div>
            </form>
          )}
          {itemCodePrefixes.length === 0 ? (
            <p className="empty-inline">No prefixes yet. Add one to start organizing item codes.</p>
          ) : (
            <div className="admin-prefix-list">
              {itemCodePrefixes.map((prefix) => (
                <article className="admin-prefix-row" key={prefix.prefix}>
                  <strong className="admin-prefix-token">{prefix.prefix}</strong>
                  <span className="admin-prefix-long-word">{prefix.long_word}</span>
                  <div className="admin-row-actions">
                    <button
                      type="button"
                      className="button button-outline button-small"
                      onClick={() => openPrefixEditor(prefix)}
                      disabled={busy}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="text-button text-danger admin-delete-button"
                      onClick={() => void deletePrefix(prefix)}
                      disabled={busy}
                    >
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "analytics" && (
        <section className="analytics-grid">
          <AnalyticsList title="Most viewed" products={topViews} metric="view_count" />
          <AnalyticsList title="Best sellers" products={topSales} metric="sold_count" />
        </section>
      )}

      {tab === "appearance" && settings && (
        <form className="admin-panel settings-form appearance-settings-form" onSubmit={(event) => void saveAppearance(event)}>
          <div className="section-heading">
            <div>
              <span className="eyebrow">Make the shop feel like yours</span>
              <h2>Design & appearance</h2>
            </div>
          </div>
          <div className="appearance-settings-grid">
            <section className="settings-group">
              <div className="settings-group-heading">
                <h3>Light theme</h3>
                <p>Choose the storefront palette and brand color customers see by default.</p>
              </div>
              <label className="field">Color palette
                <select value={settings.theme_preset} onChange={(event) => setSettings({ ...settings, theme_preset: event.target.value as StoreSettings["theme_preset"] })}>
                  <option value="linen">Warm linen</option>
                  <option value="sage">Soft sage</option>
                  <option value="rose">Rose clay</option>
                </select>
              </label>
              <div className={`appearance-palette-preview palette-${settings.theme_preset}`} aria-hidden="true">
                <span /><span /><span /><span style={{ backgroundColor: settings.accent_color }} />
              </div>
              <label className="field">Accent color
                <span className="color-control">
                  <input type="color" value={settings.accent_color} onChange={(event) => setSettings({ ...settings, accent_color: event.target.value })} />
                  <input value={settings.accent_color} onChange={(event) => setSettings({ ...settings, accent_color: event.target.value })} pattern="#[0-9a-fA-F]{6}" aria-label="Accent color hex value" />
                </span>
              </label>
            </section>

            <section className="settings-group">
              <div className="settings-group-heading">
                <h3>Typography</h3>
                <p>Use a font pairing that fits your shop. Fonts use system-safe families and need no external downloads.</p>
              </div>
              <label className="field">Font style
                <select value={settings.font_preset} onChange={(event) => setSettings({ ...settings, font_preset: event.target.value as StoreSettings["font_preset"] })}>
                  <option value="classic">Classic — sans-serif body, serif headings</option>
                  <option value="modern">Modern — clean sans-serif throughout</option>
                  <option value="editorial">Editorial — serif throughout</option>
                </select>
              </label>
              <div className={`appearance-font-preview font-${settings.font_preset}`}>
                <strong>Your shop, your style</strong>
                <span>Thoughtful details make a favorite shop.</span>
              </div>
            </section>

            <section className="settings-group appearance-dark-group">
              <div className="settings-group-heading">
                <h3>Dark mode</h3>
                <p>Let visitors choose dark mode. Their preference is saved on their device.</p>
              </div>
              <label className="appearance-toggle">
                <input
                  type="checkbox"
                  checked={settings.allow_dark_mode}
                  onChange={(event) => setSettings({ ...settings, allow_dark_mode: event.target.checked })}
                />
                <span>Allow visitors to switch to dark mode</span>
              </label>
              <label className="field">Dark theme design
                <select value={settings.dark_theme_preset} onChange={(event) => setSettings({ ...settings, dark_theme_preset: event.target.value as StoreSettings["dark_theme_preset"] })}>
                  <option value="midnight">Midnight blue</option>
                  <option value="forest">Deep forest</option>
                  <option value="plum">Plum dusk</option>
                </select>
              </label>
              <div className={`appearance-dark-preview dark-palette-${settings.dark_theme_preset}`} aria-hidden="true">
                <span /><span /><span /><span style={{ backgroundColor: settings.accent_color }} />
              </div>
            </section>
          </div>
          <div className="settings-form-actions">
            <button type="submit" className="button" disabled={busy}>{busy ? "Saving…" : "Save design settings"}</button>
          </div>
        </form>
      )}

      {tab === "settings" && settings && (
        <form className="admin-panel settings-form" onSubmit={(event) => void saveSettings(event)}>
          <div className="section-heading">
            <div><span className="eyebrow">Make it yours</span><h2>Store settings</h2></div>
          </div>
          <div className="settings-layout">
            <div className="settings-fields">
              <section className="settings-group">
                <div className="settings-group-heading">
                  <h3>Store identity</h3>
                  <p>Set the store name, logo, and contact details customers see.</p>
                </div>
                <label className="field">Store name
                  <input value={settings.store_name} onChange={(event) => setSettings({ ...settings, store_name: event.target.value })} required />
                </label>
                <label className="field">Admin Telegram username
                  <input value={settings.admin_telegram_username ?? ""} onChange={(event) => setSettings({ ...settings, admin_telegram_username: event.target.value })} placeholder="yourshop" />
                </label>
                <div className="field">
                  <span>Store logo</span>
                  <ImagePicker
                    images={settings.logo_url ? [settings.logo_url] : []}
                    max={1}
                    purpose="store-logo"
                    onChange={(images) => setSettings({ ...settings, logo_url: images[0] ?? null })}
                    onUploaded={(key) => setNewUploads((current) => [...current, key])}
                  />
                </div>
              </section>
              <section className="settings-group">
                <div className="settings-group-heading">
                  <h3>Payments & delivery</h3>
                  <p>Describe how customers can pay and any deposit instructions.</p>
                </div>
                <div className="payment-method-editor">
                  <div className="payment-method-heading">
                    <div>
                      <strong>Payment methods</strong>
                      <small>Choose the methods shown at checkout.</small>
                    </div>
                  </div>
                  {paymentOptions.map((option, index) => (
                    <div className="payment-method-card" key={`${option.id}-${index}`}>
                      <div className="payment-method-fields">
                        <label className="field">Method name
                          <input
                            value={option.label}
                            onChange={(event) => setPaymentOptions((current) => current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, label: event.target.value } : item
                            ))}
                            placeholder="Cash on Delivery"
                          />
                        </label>
                        <label className="field">Method ID
                          <input
                            value={option.id}
                            onChange={(event) => setPaymentOptions((current) => current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, id: event.target.value } : item
                            ))}
                            placeholder="cod"
                          />
                        </label>
                        <label className="field payment-method-instructions">Payment instructions
                          <textarea
                            rows={2}
                            value={option.instructions ?? ""}
                            onChange={(event) => setPaymentOptions((current) => current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, instructions: event.target.value } : item
                            ))}
                            placeholder="Account details, deposit notes, or other instructions"
                          />
                        </label>
                      </div>
                      <button
                        type="button"
                        className="text-danger payment-method-remove"
                        onClick={() => setPaymentOptions((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                  {paymentOptions.length === 0 && (
                    <p className="muted">No payment methods yet. Add one to enable checkout payments.</p>
                  )}
                  <button
                    type="button"
                    className="button button-outline payment-method-add"
                    onClick={() => setPaymentOptions((current) => [
                      ...current,
                      { id: `method-${current.length + 1}`, label: "" },
                    ])}
                  >
                    + Add payment method
                  </button>
                </div>
                <label className="field">COD / deposit note
                  <textarea rows={3} value={settings.cod_note ?? ""} onChange={(event) => setSettings({ ...settings, cod_note: event.target.value })} placeholder="Share deposit and delivery instructions." />
                </label>
              </section>
            </div>
            <div className="settings-selects">
              <section className="settings-group">
                <div className="settings-group-heading">
                  <h3>Storefront display</h3>
                  <p>Choose how product prices and stock appear to shoppers.</p>
                </div>
                <label className="field">Price unit
                  <select value={settings.currency_unit} onChange={(event) => setSettings({ ...settings, currency_unit: event.target.value as StoreSettings["currency_unit"] })}>
                    <option value="MMK">MMK — Myanmar kyat</option>
                    <option value="USD">USD — US dollar</option>
                    <option value="THB">THB — Thai baht</option>
                    <option value="SGD">SGD — Singapore dollar</option>
                    <option value="MYR">MYR — Malaysian ringgit</option>
                    <option value="JPY">JPY — Japanese yen</option>
                    <option value="CNY">CNY — Chinese yuan</option>
                    <option value="EUR">EUR — Euro</option>
                    <option value="GBP">GBP — British pound</option>
                  </select>
                </label>
                <label className="field">Hero products
                  <select value={settings.hero_mode} onChange={(event) => setSettings({ ...settings, hero_mode: event.target.value as StoreSettings["hero_mode"] })}>
                    <option value="manual">Manual selection</option><option value="random">Random picks</option><option value="popular">Popular items</option>
                  </select>
                </label>
                <label className="field">Home layout
                  <select value={settings.home_layout} onChange={(event) => setSettings({ ...settings, home_layout: event.target.value as StoreSettings["home_layout"] })}>
                    <option value="grid">Product grid</option><option value="category">Grouped by category</option>
                  </select>
                </label>
              </section>
            </div>
          </div>
          <div className="settings-form-actions">
            <button type="submit" className="button" disabled={busy}>{busy ? "Saving…" : "Save store settings"}</button>
          </div>
        </form>
      )}
        </main>
      </div>

      {editingProduct && (
        <div className="modal-backdrop" role="presentation">
          <form className="modal product-editor" role="dialog" aria-modal="true" aria-labelledby="product-editor-title" onSubmit={(event) => void saveProduct(event)}>
            <header className="product-editor-header">
              <button className="icon-button modal-close" type="button" onClick={() => void closeEditor()} aria-label="Close">×</button>
              <span className="eyebrow">{editingProduct.id ? "Update your listing" : "Add to the shop"}</span>
              <h2 id="product-editor-title">{editingProduct.id ? "Edit product" : "New product"}</h2>
            </header>
            <div className="product-editor-body">
              {error && <p className="inline-error" role="alert">{error}</p>}
              <div className="editor-grid">
                <label className="field">Product name<input value={editingProduct.name} onChange={(event) => setEditingProduct({ ...editingProduct, name: event.target.value })} required /></label>
                <label className="field admin-item-code-field">Item code
                  <span className={`admin-item-code-controls${editingProduct.id ? "" : " has-prefix"}`}>
                    {!editingProduct.id && (
                      <select
                        aria-label="Item code prefix"
                        value={selectedItemPrefix}
                        onChange={(event) => void chooseItemPrefix(event.target.value)}
                        disabled={busy}
                        required
                      >
                        <option value="">Choose prefix</option>
                        {itemCodePrefixes.map((prefix) => (
                          <option key={prefix.prefix} value={prefix.prefix}>
                            {prefix.prefix} — {prefix.long_word}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      value={editingProduct.item_code}
                      onChange={(event) => setEditingProduct({ ...editingProduct, item_code: event.target.value })}
                      readOnly={!editingProduct.id}
                      required
                    />
                  </span>
                </label>
                <label className="field">Price ({settings?.currency_unit ?? "MMK"})<input type="number" min="0" step="0.01" value={editingProduct.price} onChange={(event) => setEditingProduct({ ...editingProduct, price: Number(event.target.value) })} required /></label>
                <label className="field">Category<input value={editingProduct.category} onChange={(event) => setEditingProduct({ ...editingProduct, category: event.target.value })} required /></label>
              </div>
              {!editingProduct.id && (
                <p className="admin-item-code-help">
                  {itemCodePrefixes.length
                    ? "The next number is assigned automatically."
                    : "Add a prefix in the Item code prefixes tab first."}
                </p>
              )}
              <div className="field admin-main-image-field">
                <span>Main product photo</span>
                <ImagePicker
                  images={editingProduct.main_image ? [editingProduct.main_image] : []}
                  max={1}
                  purpose="product-image"
                  imageLabel="Main"
                  onChange={(images) => setEditingProduct({ ...editingProduct, main_image: images[0] ?? null })}
                  onUploaded={(key) => setNewUploads((current) => [...current, key])}
                />
              </div>
              <label className="field">Description<textarea rows={3} value={editingProduct.description} onChange={(event) => setEditingProduct({ ...editingProduct, description: event.target.value })} /></label>
              <div className="editor-grid">
                <label className="field">Pre-order note<input value={editingProduct.preorder_note ?? ""} onChange={(event) => setEditingProduct({ ...editingProduct, preorder_note: event.target.value })} /></label>
                <label className="field">Hero order<input type="number" value={editingProduct.hero_order} onChange={(event) => setEditingProduct({ ...editingProduct, hero_order: Number(event.target.value) })} /></label>
              </div>
              <div className="checkbox-row">
                <label><input type="checkbox" checked={editingProduct.is_preorder} onChange={(event) => setEditingProduct({ ...editingProduct, is_preorder: event.target.checked })} /> Pre-order</label>
                <label><input type="checkbox" checked={editingProduct.is_hero} onChange={(event) => setEditingProduct({ ...editingProduct, is_hero: event.target.checked })} /> Feature in hero</label>
                <label><input type="checkbox" checked={editingProduct.is_active} onChange={(event) => setEditingProduct({ ...editingProduct, is_active: event.target.checked })} /> Visible in shop</label>
              </div>
              <div className="variant-editor-heading">
                <div><span className="eyebrow">Simple stock</span><h3>Options & photos</h3></div>
                <button type="button" className="button button-outline button-small" onClick={() => setVariantDrafts((current) => [...current, { color_name: "", color_hex: "#d9d4c9", is_in_stock: false, images: [] }])}>+ Add option</button>
              </div>
              <div className="variant-editor-list">
                {variantDrafts.map((variant, index) => (
                  <div className="variant-editor" key={variant.id ?? `new-${index}`}>
                    <div className="editor-grid">
                      <label className="field">Option name<input value={variant.color_name} onChange={(event) => updateVariant(setVariantDrafts, index, { color_name: event.target.value })} required /></label>
                      <label className="field">Color<input type="color" value={variant.color_hex} onChange={(event) => updateVariant(setVariantDrafts, index, { color_hex: event.target.value })} /></label>
                      <label className="stock-toggle variant-stock-toggle">
                        <input
                          type="checkbox"
                          checked={variant.is_in_stock}
                          onChange={(event) => updateVariant(setVariantDrafts, index, { is_in_stock: event.target.checked })}
                        />
                        <span>{variant.is_in_stock ? "In stock" : "Out of stock"}</span>
                      </label>
                    </div>
                    <div className="field">
                      <span>Option photo</span>
                      <ImagePicker
                        images={variant.images}
                        max={PRODUCT_IMAGE_LIMIT}
                        purpose="product-image"
                        imageLabel="Option"
                        onChange={(images) => updateVariant(setVariantDrafts, index, { images })}
                        onUploaded={(key) => setNewUploads((current) => [...current, key])}
                      />
                    </div>
                    {variantDrafts.length > 1 && <button type="button" className="text-button text-danger variant-remove-button" onClick={() => setVariantDrafts((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Remove this option</button>}
                  </div>
                ))}
              </div>
            </div>
            <footer className="modal-actions product-editor-footer">
              <button type="button" className="button button-outline" disabled={busy} onClick={() => void closeEditor()}>Cancel</button>
              <button className="button" disabled={busy}>{busy ? "Saving…" : "Save product"}</button>
            </footer>
          </form>
        </div>
      )}
    </div>
  );
}

function updateVariant(
  setVariants: Dispatch<SetStateAction<VariantDraft[]>>,
  index: number,
  values: Partial<VariantDraft>,
) {
  setVariants((current) => current.map((variant, itemIndex) =>
    itemIndex === index ? { ...variant, ...values } : variant
  ));
}

function AnalyticsList({
  title,
  products,
  metric,
}: {
  title: string;
  products: Product[];
  metric: "view_count" | "sold_count";
}) {
  return (
    <article className="admin-panel analytics-card">
      <span className="eyebrow">Across the catalog</span><h2>{title}</h2>
      {products.map((product, index) => (
        <div className="analytics-row" key={product.id}>
          <span className="analytics-rank">{String(index + 1).padStart(2, "0")}</span>
          <span>{product.name}<small>{product.item_code}</small></span>
          <strong className="analytics-metric">{product[metric].toLocaleString()}<small>{metric === "view_count" ? "views" : "sold"}</small></strong>
        </div>
      ))}
      {products.length === 0 && <p className="analytics-empty muted">Add products to see your insights.</p>}
    </article>
  );
}
