import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  getPaymentOptions,
  PRODUCT_IMAGE_LIMIT,
  type Order,
  type PaymentOption,
  type Product,
  type ProductVariant,
  type StoreSettings,
} from "@small-shop/shared";
import { ImagePicker } from "../components/ImagePicker";
import { Page } from "../components/Page";
import { useStore } from "../context/StoreProvider";
import { deleteStorageImages, getImageUrl, storageObjectPaths } from "../lib/images";
import { getMobileSupabase } from "../lib/supabase";
import { palette } from "../theme";

type AdminTab = "products" | "orders" | "settings" | "analytics";
type VariantDraft = {
  id?: string;
  color_name: string;
  color_hex: string;
  is_in_stock: boolean;
  images: string[];
};
type ProductDraft = {
  id: string;
  item_code: string;
  main_image: string | null;
  name: string;
  description: string;
  price: string;
  category: string;
  is_preorder: boolean;
  preorder_note: string;
  is_hero: boolean;
  hero_order: string;
  is_active: boolean;
};

const blankProduct = (): ProductDraft => ({
  id: "",
  item_code: "",
  main_image: null,
  name: "",
  description: "",
  price: "",
  category: "",
  is_preorder: false,
  preorder_note: "",
  is_hero: false,
  hero_order: "0",
  is_active: true,
});

function variantDrafts(variants: ProductVariant[]): VariantDraft[] {
  return variants.map((variant) => ({
    id: variant.id,
    color_name: variant.color_name,
    color_hex: variant.color_hex ?? "#d9d4c9",
    is_in_stock: variant.is_in_stock,
    images: [...variant.images],
  }));
}

export function AdminScreen() {
  const { profile, settings: publicSettings, refreshCatalog } = useStore();
  const [tab, setTab] = useState<AdminTab>("products");
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [originalLogo, setOriginalLogo] = useState<string | null>(null);
  const [originalMainImage, setOriginalMainImage] = useState<string | null>(null);
  const [paymentOptions, setPaymentOptions] = useState<PaymentOption[]>([]);
  const [productUploads, setProductUploads] = useState<string[]>([]);
  const [logoUploads, setLogoUploads] = useState<string[]>([]);
  const [draft, setDraft] = useState<ProductDraft | null>(null);
  const [originalVariants, setOriginalVariants] = useState<ProductVariant[]>([]);
  const [variants, setVariants] = useState<VariantDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const accent = settings?.accent_color ?? publicSettings?.accent_color ?? "#2563eb";

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = getMobileSupabase();
      const [productsResult, variantsResult, ordersResult, settingsResult] = await Promise.all([
        supabase.from("products").select("*").order("created_at", { ascending: false }),
        supabase.from("product_variants").select("*"),
        supabase.from("orders")
          .select("id,order_code,user_id,product_id,variant_id,payment_method,status,created_at,confirmed_at,customer_name,phone_number,delivery_address,products(name,item_code),product_variants(color_name),profiles(email,full_name,phone_number,delivery_address)")
          .order("created_at", { ascending: false }),
        supabase.from("store_settings").select("*").limit(1).maybeSingle(),
      ]);
      if (productsResult.error) throw productsResult.error;
      if (variantsResult.error) throw variantsResult.error;
      if (ordersResult.error) throw ordersResult.error;
      if (settingsResult.error) throw settingsResult.error;
      const allVariants = variantsResult.data as ProductVariant[];
      setProducts((productsResult.data ?? []).map((product) => ({
        ...product,
        variants: allVariants.filter((variant) => variant.product_id === product.id),
      })) as Product[]);
      setOrders((ordersResult.data ?? []) as unknown as Order[]);
      setSettings(settingsResult.data as StoreSettings | null);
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

  const openEditor = (product?: Product) => {
    setError(null);
    setProductUploads([]);
    setOriginalMainImage(product?.main_image ?? null);
    if (!product) {
      setDraft(blankProduct());
      setOriginalVariants([]);
      setVariants([{ color_name: "Default", color_hex: "#d9d4c9", is_in_stock: false, images: [] }]);
      return;
    }
    setDraft({
      id: product.id,
      item_code: product.item_code,
      main_image: product.main_image,
      name: product.name,
      description: product.description,
      price: String(product.price),
      category: product.category,
      is_preorder: product.is_preorder,
      preorder_note: product.preorder_note ?? "",
      is_hero: product.is_hero,
      hero_order: String(product.hero_order),
      is_active: product.is_active,
    });
    setOriginalVariants(product.variants);
    setVariants(variantDrafts(product.variants));
  };

  const closeEditor = async () => {
    if (productUploads.length) {
      try {
        await deleteStorageImages(storageObjectPaths(productUploads));
      } catch (cleanupError) {
        setError(cleanupError instanceof Error ? cleanupError.message : "Could not clean up uploaded images.");
        return;
      }
    }
    setProductUploads([]);
    setDraft(null);
    setVariants([]);
    setOriginalVariants([]);
    setOriginalMainImage(null);
  };

  const saveProduct = async () => {
    if (!draft) return;
    if (!draft.name.trim() || !draft.item_code.trim() || !draft.category.trim()) {
      setError("Product name, item code, and category are required.");
      return;
    }
    const price = Number(draft.price);
    if (!Number.isFinite(price) || price < 0) {
      setError("Enter a valid non-negative price.");
      return;
    }
    if (variants.some((variant) =>
      !variant.color_name.trim()
      || variant.images.length > PRODUCT_IMAGE_LIMIT
    )) {
      setError("Each option needs a name and at most one photo.");
      return;
    }

    setBusy(true);
    setError(null);
    const finalImages = new Set([
      ...(draft.main_image ? [draft.main_image] : []),
      ...variants.flatMap((variant) => variant.images),
    ]);
    const staleImages = originalVariants.flatMap((original) => {
      const current = variants.find((variant) => variant.id === original.id);
      return current
        ? original.images.filter((image) => !current.images.includes(image))
        : original.images;
    });
    if (originalMainImage && originalMainImage !== draft.main_image) {
      staleImages.push(originalMainImage);
    }
    staleImages.push(...productUploads.filter((key) => !finalImages.has(key)));

    try {
      await deleteStorageImages(storageObjectPaths(staleImages));
      const supabase = getMobileSupabase();
      const productValues = {
        item_code: draft.item_code.trim(),
        main_image: draft.main_image,
        name: draft.name.trim(),
        description: draft.description,
        price,
        category: draft.category.trim(),
        is_preorder: draft.is_preorder,
        preorder_note: draft.preorder_note.trim() || null,
        is_hero: draft.is_hero,
        hero_order: Number(draft.hero_order) || 0,
        is_active: draft.is_active,
      };
      let productId = draft.id;
      if (productId) {
        const { error: updateError } = await supabase.from("products")
          .update(productValues).eq("id", productId);
        if (updateError) throw updateError;
      } else {
        const { data, error: insertError } = await supabase.from("products")
          .insert(productValues).select("id").single();
        if (insertError) throw insertError;
        productId = data.id;
      }

      for (const variant of variants) {
        const values = {
          product_id: productId,
          color_name: variant.color_name.trim(),
          color_hex: variant.color_hex || null,
          is_in_stock: variant.is_in_stock,
          images: variant.images,
        };
        const result = variant.id
          ? await supabase.from("product_variants").update(values).eq("id", variant.id)
          : await supabase.from("product_variants").insert(values);
        if (result.error) throw result.error;
      }
      const keptIds = variants.flatMap((variant) => variant.id ? [variant.id] : []);
      const removedIds = originalVariants.filter((variant) => !keptIds.includes(variant.id)).map((variant) => variant.id);
      if (removedIds.length) {
        const { error: deleteError } = await supabase.from("product_variants").delete().in("id", removedIds);
        if (deleteError) throw deleteError;
      }
      setDraft(null);
      setProductUploads([]);
      await Promise.all([loadAdminData(), refreshCatalog()]);
      setNotice("Product saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save product.");
    } finally {
      setBusy(false);
    }
  };

  const deleteProduct = async (product: Product) => {
    Alert.alert("Delete product?", `Delete “${product.name}” and its variants?`, [
      { text: "Keep it", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          setBusy(true);
          setError(null);
          void (async () => {
            try {
              await deleteStorageImages(storageObjectPaths([
                product.main_image,
                ...product.variants.flatMap((variant) => variant.images),
              ]));
              const { error: deleteError } = await getMobileSupabase().from("products").delete().eq("id", product.id);
              if (deleteError) throw deleteError;
              await Promise.all([loadAdminData(), refreshCatalog()]);
              setNotice(`${product.name} deleted.`);
            } catch (deleteError) {
              setError(deleteError instanceof Error ? deleteError.message : "Could not delete product.");
            } finally {
              setBusy(false);
            }
          })();
        },
      },
    ]);
  };

  const saveSettings = async () => {
    if (!settings) return;
    if (!/^#[\da-f]{6}$/i.test(settings.accent_color)) {
      setError("Accent color must be a six-digit hex value.");
      return;
    }
    setBusy(true);
    setError(null);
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
        ...(originalLogo && originalLogo !== settings.logo_url ? [originalLogo] : []),
        ...logoUploads.filter((key) => key !== settings.logo_url),
      ];
      await deleteStorageImages(storageObjectPaths(staleLogos));
      const { error: saveError } = await getMobileSupabase().from("store_settings")
        .update({
          store_name: settings.store_name.trim(),
          logo_url: settings.logo_url,
          accent_color: settings.accent_color,
          hero_mode: settings.hero_mode,
          home_layout: settings.home_layout,
          payment_options: options,
          cod_note: settings.cod_note,
          admin_telegram_username: settings.admin_telegram_username?.replace(/^@/, "").trim() || null,
        })
        .eq("id", settings.id);
      if (saveError) throw saveError;
      setOriginalLogo(settings.logo_url);
      setLogoUploads([]);
      await Promise.all([loadAdminData(), refreshCatalog()]);
      setNotice("Store settings saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save store settings.");
    } finally {
      setBusy(false);
    }
  };

  const updateOrder = async (order: Order, status: Order["status"]) => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: updateError } = await getMobileSupabase().from("orders")
        .update({ status })
        .eq("id", order.id)
        .eq("status", order.status)
        .select("id")
        .maybeSingle();
      if (updateError) throw updateError;
      if (!data) throw new Error("This order changed before the update completed. Refresh and try again.");
      await loadAdminData();
      setNotice(`Order ${order.order_code} marked ${status}.`);
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update order.");
    } finally {
      setBusy(false);
    }
  };

  const topViews = useMemo(() => [...products].sort((a, b) => b.view_count - a.view_count).slice(0, 5), [products]);
  const topSales = useMemo(() => [...products].sort((a, b) => b.sold_count - a.sold_count).slice(0, 5), [products]);

  if (loading) {
    return <Page><ActivityIndicator color={accent} /><Text style={styles.muted}>Loading dashboard…</Text></Page>;
  }

  return (
    <Page>
      <Text style={[styles.eyebrow, { color: accent }]}>A simple shop back office</Text>
      <Text style={styles.title}>Admin dashboard</Text>
      <Text style={styles.muted}>Welcome, {profile?.full_name || profile?.email}.</Text>
      {(error || notice) && (
        <View style={[styles.notice, { backgroundColor: error ? "#f7e5e2" : "#e0f2e7" }]}>
          <Text style={{ color: error ? palette.danger : palette.success, flex: 1 }}>{error ?? notice}</Text>
          <Pressable onPress={() => { setError(null); setNotice(null); }}><Text style={styles.dismiss}>×</Text></Pressable>
        </View>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {([
          ["products", "Products"],
          ["orders", "Orders"],
          ["analytics", "Insights"],
          ["settings", "Settings"],
        ] as const).map(([id, label]) => (
          <Pressable key={id} onPress={() => setTab(id)} style={[styles.tab, tab === id && { backgroundColor: accent }]}>
            <Text style={[styles.tabText, tab === id && styles.activeTabText]}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {tab === "products" && (
        <View style={styles.panel}>
          <View style={styles.sectionHeading}>
            <View><Text style={[styles.eyebrow, { color: accent }]}>Your catalog</Text><Text style={styles.sectionTitle}>Products & stock</Text></View>
            <Pressable style={[styles.smallButton, { backgroundColor: accent }]} onPress={() => openEditor()}>
              <Text style={styles.smallButtonText}>+ Add</Text>
            </Pressable>
          </View>
          {products.map((product) => (
            <View key={product.id} style={styles.productRow}>
              {getImageUrl(product.main_image)
                ? (
                  <Image
                    source={{ uri: getImageUrl(product.main_image) ?? undefined, cache: "default" }}
                    style={styles.productPhoto}
                    resizeMode="cover"
                  />
                )
                : (
                  <View style={styles.productPhotoPlaceholder}>
                    <Text style={styles.muted}>No main photo</Text>
                  </View>
                )}
              <View style={styles.productHeading}>
                <Text style={styles.productName}>{product.name}</Text>
                <Text style={styles.muted}>{product.item_code} · {product.category} · {product.is_active ? "Live" : "Hidden"}</Text>
              </View>
              {product.variants.map((variant) => (
                <View key={variant.id} style={styles.variantStatusRow}>
                  <Text style={styles.variantStatusText}>
                    <Text style={!variant.is_in_stock ? styles.variantStatusOut : undefined}>
                      {variant.color_name}
                    </Text>
                    {" · "}{variant.is_in_stock ? "In stock" : "Out of stock"}
                  </Text>
                </View>
              ))}
              <View style={styles.rowActions}>
                <Pressable onPress={() => openEditor(product)}><Text style={[styles.link, { color: accent }]}>Edit</Text></Pressable>
                <Pressable onPress={() => void deleteProduct(product)} disabled={busy}><Text style={styles.dangerLink}>Delete</Text></Pressable>
              </View>
            </View>
          ))}
          {products.length === 0 && <Text style={styles.muted}>Add your first product to get started.</Text>}
        </View>
      )}

      {tab === "orders" && (
        <View style={styles.panel}>
          <Text style={[styles.eyebrow, { color: accent }]}>A little follow-through</Text>
          <Text style={styles.sectionTitle}>Orders</Text>
          {orders.map((order) => (
            <View key={order.id} style={styles.orderRow}>
              <View style={styles.orderMain}>
                <Text style={styles.productName}>{order.products?.name ?? "Product removed"}</Text>
                <Text style={styles.muted}>{order.order_code} · {order.products?.item_code ?? "—"} · {order.product_variants?.color_name ?? "Option removed"}</Text>
                <Text style={styles.muted}>Customer: {order.customer_name || order.profiles?.full_name || order.profiles?.email || order.user_id}</Text>
                <Text style={styles.muted}>Phone: {order.phone_number || order.profiles?.phone_number || "—"}</Text>
                <Text style={styles.muted}>Address: {order.delivery_address || order.profiles?.delivery_address || "—"}</Text>
                <Text style={styles.muted}>{order.payment_method}</Text>
              </View>
              <View style={styles.orderActions}>
                <Text style={[styles.status, statusColors[order.status]]}>{order.status}</Text>
                {order.status === "pending" && <Pressable style={[styles.smallButton, { backgroundColor: accent }]} disabled={busy} onPress={() => void updateOrder(order, "confirmed")}><Text style={styles.smallButtonText}>Confirm sale</Text></Pressable>}
                {order.status === "confirmed" && <Pressable style={styles.outlineButton} disabled={busy} onPress={() => void updateOrder(order, "cancelled")}><Text style={styles.outlineText}>Cancel / revert</Text></Pressable>}
                {order.status === "cancelled" && <Pressable style={styles.outlineButton} disabled={busy} onPress={() => void updateOrder(order, "pending")}><Text style={styles.outlineText}>Reopen</Text></Pressable>}
              </View>
            </View>
          ))}
          {orders.length === 0 && <Text style={styles.muted}>New orders will show up here.</Text>}
        </View>
      )}

      {tab === "analytics" && (
        <View style={styles.panel}>
          <Analytics title="Most viewed" products={topViews} metric="view_count" accent={accent} />
          <Analytics title="Best sellers" products={topSales} metric="sold_count" accent={accent} />
        </View>
      )}

      {tab === "settings" && settings && (
        <View style={styles.panel}>
          <Text style={[styles.eyebrow, { color: accent }]}>Make it yours</Text>
          <Text style={styles.sectionTitle}>Store settings</Text>
          <Field label="Store name" value={settings.store_name} onChangeText={(value) => setSettings({ ...settings, store_name: value })} />
          <Field label="Admin Telegram username" value={settings.admin_telegram_username ?? ""} onChangeText={(value) => setSettings({ ...settings, admin_telegram_username: value })} placeholder="yourshop" />
          <Field label="Accent color" value={settings.accent_color} onChangeText={(value) => setSettings({ ...settings, accent_color: value })} placeholder="#2563eb" />
          <View style={styles.field}>
            <Text style={styles.fieldLabel}>Shop logo</Text>
            <ImagePicker
              images={settings.logo_url ? [settings.logo_url] : []}
              max={1}
              purpose="store-logo"
              accent={accent}
              onChange={(images) => setSettings({ ...settings, logo_url: images[0] ?? null })}
              onUploaded={(key) => setLogoUploads((current) => [...current, key])}
            />
          </View>
          <ChoiceField
            label="Hero products"
            value={settings.hero_mode}
            choices={[["manual", "Manual"], ["random", "Random"], ["popular", "Popular"]]}
            accent={accent}
            onChange={(value) => setSettings({ ...settings, hero_mode: value as StoreSettings["hero_mode"] })}
          />
          <ChoiceField
            label="Home layout"
            value={settings.home_layout}
            choices={[["grid", "Grid"], ["category", "Category"]]}
            accent={accent}
            onChange={(value) => setSettings({ ...settings, home_layout: value as StoreSettings["home_layout"] })}
          />
          <View style={styles.paymentEditor}>
            <View style={styles.paymentHeading}>
              <Text style={styles.fieldLabel}>Payment methods</Text>
              <Text style={styles.helper}>Choose the methods shown at checkout.</Text>
            </View>
            {paymentOptions.map((option, index) => (
              <View key={`${option.id}-${index}`} style={styles.paymentCard}>
                <Field
                  label="Method name"
                  value={option.label}
                  onChangeText={(value) => setPaymentOptions((current) => current.map((item, itemIndex) =>
                    itemIndex === index ? { ...item, label: value } : item
                  ))}
                  placeholder="Cash on Delivery"
                />
                <Field
                  label="Method ID"
                  value={option.id}
                  onChangeText={(value) => setPaymentOptions((current) => current.map((item, itemIndex) =>
                    itemIndex === index ? { ...item, id: value } : item
                  ))}
                  placeholder="cod"
                />
                <Field
                  label="Payment instructions"
                  value={option.instructions ?? ""}
                  onChangeText={(value) => setPaymentOptions((current) => current.map((item, itemIndex) =>
                    itemIndex === index ? { ...item, instructions: value } : item
                  ))}
                  multiline
                  placeholder="Account details or deposit notes"
                />
                <Pressable
                  onPress={() => setPaymentOptions((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                >
                  <Text style={styles.dangerLink}>Remove method</Text>
                </Pressable>
              </View>
            ))}
            {paymentOptions.length === 0 && <Text style={styles.helper}>No payment methods yet.</Text>}
            <Pressable
              style={styles.outlineButton}
              onPress={() => setPaymentOptions((current) => [
                ...current,
                { id: `method-${current.length + 1}`, label: "" },
              ])}
            >
              <Text style={styles.outlineText}>+ Add payment method</Text>
            </Pressable>
          </View>
          <Field label="COD / payment note" value={settings.cod_note ?? ""} onChangeText={(value) => setSettings({ ...settings, cod_note: value })} multiline placeholder="Deposit or delivery instructions" />
          <Pressable style={[styles.primaryButton, { backgroundColor: accent }]} disabled={busy} onPress={() => void saveSettings()}>
            <Text style={styles.primaryButtonText}>{busy ? "Saving…" : "Save settings"}</Text>
          </Pressable>
        </View>
      )}

      <Modal visible={draft !== null} animationType="slide" onRequestClose={() => void closeEditor()}>
        <View style={styles.modalRoot}>
          <View style={styles.modalHeading}>
            <View style={{ flex: 1 }}><Text style={[styles.eyebrow, { color: accent }]}>{draft?.id ? "Update your listing" : "Add to the shop"}</Text><Text style={styles.sectionTitle}>{draft?.id ? "Edit product" : "New product"}</Text></View>
            <Pressable onPress={() => void closeEditor()}><Text style={styles.close}>×</Text></Pressable>
          </View>
          {draft && (
            <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
              <Field label="Product name" value={draft.name} onChangeText={(value) => setDraft({ ...draft, name: value })} />
              <Field label="Item code" value={draft.item_code} onChangeText={(value) => setDraft({ ...draft, item_code: value })} />
              <Field label="Price" value={draft.price} onChangeText={(value) => setDraft({ ...draft, price: value })} keyboardType="decimal-pad" />
              <Field label="Category" value={draft.category} onChangeText={(value) => setDraft({ ...draft, category: value })} />
              <View style={styles.field}>
                <Text style={styles.fieldLabel}>Main product photo</Text>
                <ImagePicker
                  images={draft.main_image ? [draft.main_image] : []}
                  max={1}
                  purpose="product-image"
                  imageLabel="Main"
                  accent={accent}
                  onChange={(images) => setDraft({ ...draft, main_image: images[0] ?? null })}
                  onUploaded={(key) => setProductUploads((current) => [...current, key])}
                />
              </View>
              <Field label="Description" value={draft.description} onChangeText={(value) => setDraft({ ...draft, description: value })} multiline />
              <Field label="Pre-order note" value={draft.preorder_note} onChangeText={(value) => setDraft({ ...draft, preorder_note: value })} />
              <Field label="Hero order" value={draft.hero_order} onChangeText={(value) => setDraft({ ...draft, hero_order: value })} keyboardType="number-pad" />
              <Toggle label="Pre-order" value={draft.is_preorder} onChange={(value) => setDraft({ ...draft, is_preorder: value })} accent={accent} />
              <Toggle label="Feature in hero" value={draft.is_hero} onChange={(value) => setDraft({ ...draft, is_hero: value })} accent={accent} />
              <Toggle label="Visible in shop" value={draft.is_active} onChange={(value) => setDraft({ ...draft, is_active: value })} accent={accent} />
              <View style={styles.sectionHeading}>
                <Text style={styles.sectionTitle}>Options & photos</Text>
                <Pressable onPress={() => setVariants((current) => [...current, { color_name: "", color_hex: "#d9d4c9", is_in_stock: false, images: [] }])}>
                  <Text style={[styles.link, { color: accent }]}>+ Option</Text>
                </Pressable>
              </View>
              {variants.map((variant, index) => (
                <View key={variant.id ?? `new-${index}`} style={styles.variantEditor}>
                  <Field label="Option name" value={variant.color_name} onChangeText={(value) => updateVariant(setVariants, index, { color_name: value })} />
                  <Field label="Color hex" value={variant.color_hex} onChangeText={(value) => updateVariant(setVariants, index, { color_hex: value })} />
                  <Toggle
                    label={variant.is_in_stock ? "In stock" : "Out of stock"}
                    value={variant.is_in_stock}
                    onChange={(value) => updateVariant(setVariants, index, { is_in_stock: value })}
                    accent={accent}
                    disabled={busy}
                  />
                  <View style={styles.field}>
                    <Text style={styles.fieldLabel}>Option photo</Text>
                    <ImagePicker
                      images={variant.images}
                      max={PRODUCT_IMAGE_LIMIT}
                      purpose="product-image"
                      imageLabel="Option"
                      accent={accent}
                      onChange={(images) => updateVariant(setVariants, index, { images })}
                      onUploaded={(key) => setProductUploads((current) => [...current, key])}
                    />
                  </View>
                  {variants.length > 1 && <Pressable onPress={() => setVariants((current) => current.filter((_, itemIndex) => itemIndex !== index))}><Text style={styles.dangerLink}>Remove option</Text></Pressable>}
                </View>
              ))}
              {error && <Text style={styles.error}>{error}</Text>}
              <View style={styles.modalActions}>
                <Pressable style={styles.outlineButton} disabled={busy} onPress={() => void closeEditor()}><Text style={styles.outlineText}>Cancel</Text></Pressable>
                <Pressable style={[styles.primaryButton, { backgroundColor: accent }]} disabled={busy} onPress={() => void saveProduct()}><Text style={styles.primaryButtonText}>{busy ? "Saving…" : "Save product"}</Text></Pressable>
              </View>
            </ScrollView>
          )}
        </View>
      </Modal>
    </Page>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline = false,
  keyboardType = "default",
  helper,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: "default" | "decimal-pad" | "number-pad";
  helper?: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={palette.muted}
        multiline={multiline}
        keyboardType={keyboardType}
        style={[styles.input, multiline && styles.multiline]}
      />
      {helper && <Text style={styles.helper}>{helper}</Text>}
    </View>
  );
}

function ChoiceField({
  label,
  value,
  choices,
  accent,
  onChange,
}: {
  label: string;
  value: string;
  choices: Array<[string, string]>;
  accent: string;
  onChange: (value: string) => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.choiceRow}>
        {choices.map(([id, title]) => (
          <Pressable key={id} onPress={() => onChange(id)} style={[styles.choice, value === id && { borderColor: accent, backgroundColor: `${accent}18` }]}>
            <Text style={[styles.choiceText, value === id && { color: accent }]}>{title}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Toggle({
  label,
  value,
  onChange,
  accent,
  disabled = false,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  accent: string;
  disabled?: boolean;
}) {
  return (
    <Pressable style={styles.toggleRow} onPress={() => onChange(!value)} disabled={disabled}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={[styles.toggle, value && { backgroundColor: accent }]}><View style={[styles.toggleKnob, value && styles.toggleKnobOn]} /></View>
    </Pressable>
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

function Analytics({
  title,
  products,
  metric,
  accent,
}: {
  title: string;
  products: Product[];
  metric: "view_count" | "sold_count";
  accent: string;
}) {
  return (
    <View style={styles.analytics}>
      <Text style={[styles.eyebrow, { color: accent }]}>Across the catalog</Text>
      <Text style={styles.sectionTitle}>{title}</Text>
      {products.map((product, index) => (
        <View key={product.id} style={styles.analyticsRow}>
          <Text style={[styles.rank, { color: accent }]}>0{index + 1}</Text>
          <View style={{ flex: 1 }}><Text style={styles.productName}>{product.name}</Text><Text style={styles.muted}>{product.item_code}</Text></View>
          <Text style={styles.metric}>{product[metric].toLocaleString()}</Text>
        </View>
      ))}
      {!products.length && <Text style={styles.muted}>Add products to see insights.</Text>}
    </View>
  );
}

const statusColors = StyleSheet.create({
  pending: { color: "#885d13", backgroundColor: "#fff1d2" },
  confirmed: { color: "#28603d", backgroundColor: "#e0f2e7" },
  cancelled: { color: "#a64137", backgroundColor: "#f7e5e2" },
});

const styles = StyleSheet.create({
  muted: { color: palette.muted, fontSize: 12, lineHeight: 18 },
  eyebrow: { fontSize: 10, fontWeight: "700", letterSpacing: 1.1, textTransform: "uppercase", marginBottom: 5 },
  title: { color: palette.ink, fontSize: 28, fontWeight: "700" },
  sectionTitle: { color: palette.ink, fontSize: 21, fontWeight: "700" },
  notice: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, borderRadius: 12, marginTop: 16 },
  dismiss: { color: palette.muted, fontSize: 20 },
  tabs: { gap: 7, paddingVertical: 15 },
  tab: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, backgroundColor: palette.soft },
  tabText: { color: palette.muted, fontSize: 12, fontWeight: "700" },
  activeTabText: { color: "#fff" },
  panel: { padding: 16, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, marginBottom: 16 },
  sectionHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 11 },
  smallButton: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18 },
  smallButtonText: { color: "#fff", fontSize: 11, fontWeight: "700" },
  productRow: { overflow: "hidden", marginBottom: 12, borderWidth: 1, borderColor: palette.line, borderRadius: 14, backgroundColor: palette.surface, gap: 9 },
  productPhoto: { width: "100%", height: 180, backgroundColor: palette.soft },
  productPhotoPlaceholder: { width: "100%", height: 180, alignItems: "center", justifyContent: "center", backgroundColor: palette.soft },
  productHeading: { gap: 3, paddingHorizontal: 12 },
  productName: { color: palette.ink, fontWeight: "700" },
  variantStatusRow: { marginHorizontal: 12 },
  variantStatusText: { color: palette.muted, fontSize: 12 },
  variantStatusOut: { textDecorationLine: "line-through" },
  rowActions: { flexDirection: "row", gap: 16, marginTop: 2, paddingHorizontal: 12, paddingBottom: 12 },
  link: { fontSize: 12, fontWeight: "700" },
  dangerLink: { color: palette.danger, fontSize: 12, fontWeight: "700", paddingVertical: 4 },
  orderRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 9, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.line, paddingVertical: 14 },
  orderMain: { flex: 1, gap: 4 },
  orderActions: { alignItems: "flex-end", gap: 8 },
  status: { textTransform: "capitalize", overflow: "hidden", borderRadius: 15, paddingHorizontal: 8, paddingVertical: 4, fontSize: 10, fontWeight: "700" },
  outlineButton: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 18, borderWidth: 1, borderColor: palette.line },
  outlineText: { color: palette.ink, fontSize: 11, fontWeight: "700" },
  field: { gap: 7, marginTop: 15 },
  fieldLabel: { color: palette.ink, fontSize: 12, fontWeight: "700" },
  paymentEditor: { gap: 10, marginTop: 15 },
  paymentHeading: { gap: 4 },
  paymentCard: { gap: 1, padding: 12, borderWidth: 1, borderColor: palette.line, borderRadius: 12, backgroundColor: palette.soft },
  input: { minHeight: 43, borderWidth: 1, borderColor: palette.line, borderRadius: 10, backgroundColor: "#fff", color: palette.ink, paddingHorizontal: 11, paddingVertical: 9, fontSize: 13 },
  multiline: { minHeight: 85, textAlignVertical: "top" },
  helper: { color: palette.muted, fontSize: 10 },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: { borderWidth: 1, borderColor: palette.line, borderRadius: 18, paddingHorizontal: 11, paddingVertical: 8 },
  choiceText: { color: palette.muted, fontSize: 11, fontWeight: "700" },
  primaryButton: { minHeight: 46, borderRadius: 24, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, marginTop: 18 },
  primaryButtonText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  toggleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 8 },
  toggle: { width: 42, height: 25, borderRadius: 14, backgroundColor: "#d7d2c8", justifyContent: "center", paddingHorizontal: 3 },
  toggleKnob: { width: 19, height: 19, borderRadius: 10, backgroundColor: "#fff" },
  toggleKnobOn: { alignSelf: "flex-end" },
  analytics: { marginBottom: 23 },
  analyticsRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.line },
  rank: { width: 25, fontSize: 15, fontWeight: "700" },
  metric: { color: palette.ink, fontWeight: "700" },
  modalRoot: { flex: 1, backgroundColor: palette.background, paddingTop: 46 },
  modalHeading: { flexDirection: "row", alignItems: "center", paddingHorizontal: 17, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: palette.line },
  close: { color: palette.muted, fontSize: 30, paddingHorizontal: 8 },
  modalContent: { padding: 17, paddingBottom: 40 },
  variantEditor: { padding: 13, borderRadius: 13, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.surface, marginTop: 12 },
  modalActions: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 12 },
  error: { color: palette.danger, marginTop: 10, fontSize: 12 },
});
