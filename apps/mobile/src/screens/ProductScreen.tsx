import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { formatMoney, getStockLabel } from "@small-shop/shared";
import { CheckoutModal } from "../components/CheckoutModal";
import { Page } from "../components/Page";
import { useStore } from "../context/StoreProvider";
import { getImageUrl } from "../lib/images";
import { getMobileSupabase } from "../lib/supabase";
import type { RootStackParamList } from "../lib/types";
import { palette } from "../theme";

type Props = NativeStackScreenProps<RootStackParamList, "Product">;

export function ProductScreen({ navigation, route }: Props) {
  const { products, settings, loading, profile, toggleSavedProduct } = useStore();
  const { productId } = route.params;
  const product = products.find((item) => item.id === productId);
  const [variantId, setVariantId] = useState("");
  const [imageIndex, setImageIndex] = useState(0);
  const [checkoutVisible, setCheckoutVisible] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const viewedId = useRef("");
  const accent = settings?.accent_color ?? "#2563eb";

  useEffect(() => {
    if (viewedId.current === productId) return;
    viewedId.current = productId;
    void getMobileSupabase().rpc("increment_product_view", { product_id: productId })
      .then(({ error }) => {
        if (error) console.error("Could not record product view", error);
      });
  }, [productId]);

  useEffect(() => {
    if (!product) return;
    setVariantId(product.variants[0]?.id ?? "");
    setImageIndex(0);
  }, [product?.id]);

  const selectedVariant = product?.variants.find((variant) => variant.id === variantId);
  const images = [...new Set([
    product?.main_image,
    ...(product?.variants.flatMap((variant) => variant.images) ?? []),
  ].filter((image): image is string => Boolean(image)))];
  const selectedImage = getImageUrl(images[imageIndex]);
  const isSaved = Boolean(profile && product && profile.saved_product_ids.includes(product.id));
  const stockLabel = selectedVariant
    ? getStockLabel(selectedVariant.is_in_stock)
    : "Out of Stock";

  if (!product) {
    return <Page>{loading
      ? <ActivityIndicator color={accent} style={styles.loading} />
      : <Text style={styles.muted}>This item isn’t available.</Text>}
    </Page>;
  }

  const unavailable = !selectedVariant || !selectedVariant.is_in_stock;
  const saveLater = async () => {
    if (!profile) {
      navigation.navigate("Profile");
      return;
    }
    try {
      await toggleSavedProduct(product.id);
      setMessage(isSaved ? "Removed from Buy Later." : "Saved for later.");
    } catch (saveError) {
      setMessage(saveError instanceof Error ? saveError.message : "Could not update saved items.");
    }
  };

  return (
    <Page>
      <Pressable onPress={() => navigation.goBack()}><Text style={[styles.back, { color: accent }]}>← Back to shop</Text></Pressable>
      <View style={styles.mainImage}>
        {selectedImage
          ? <Image source={{ uri: selectedImage }} style={styles.image} resizeMode="cover" />
          : <View style={styles.imagePlaceholder}><Text style={styles.muted}>A shop favorite</Text></View>}
        {product.is_preorder && <Text style={[styles.preorderBadge, { backgroundColor: accent }]}>Pre-order</Text>}
      </View>
      {images.length > 1 && (
        <View style={styles.thumbnails}>
          {images.map((image, index) => {
            const uri = getImageUrl(image);
            return uri ? (
              <Pressable key={`${image}-${index}`} onPress={() => setImageIndex(index)} style={[styles.thumbnail, imageIndex === index && { borderColor: accent }]}>
                <Image source={{ uri }} style={styles.thumbnailImage} />
              </Pressable>
            ) : null;
          })}
        </View>
      )}
      <View style={styles.productInfo}>
        <Text style={[styles.eyebrow, { color: accent }]}>{product.category} · {product.item_code}</Text>
        <Text style={styles.title}>{product.name}</Text>
        <Text style={styles.price}>{formatMoney(product.price, settings?.currency_unit)}</Text>
        <Text style={styles.description}>{product.description || "A thoughtful pick from our shop."}</Text>
        {product.variants.length > 0 && (
          <View style={styles.options}>
            <Text style={styles.label}>Choose an option{selectedVariant ? ` · ${selectedVariant.color_name}` : ""}</Text>
            <View style={styles.optionChips}>
              {product.variants.map((variant) => (
                <Pressable
                  key={variant.id}
                  onPress={() => {
                    setVariantId(variant.id);
                    const variantImageIndex = variant.images[0]
                      ? [product.main_image, ...variant.images].filter((image): image is string => Boolean(image)).indexOf(variant.images[0])
                      : 0;
                    setImageIndex(Math.max(0, variantImageIndex));
                  }}
                  style={[styles.optionChip, variant.id === variantId && { borderColor: accent }]}
                >
                  {variant.color_hex && <View style={[styles.colorDot, { backgroundColor: variant.color_hex }]} />}
                  <Text style={styles.optionText}>{variant.color_name}</Text>
                  {!variant.is_in_stock && <Text style={styles.outText}> · out</Text>}
                </Pressable>
              ))}
            </View>
            <Text style={[styles.stock, { color: stockLabel === "Out of Stock" ? palette.danger : palette.success }]}>{stockLabel}</Text>
          </View>
        )}
        {product.is_preorder && product.preorder_note && (
          <View style={styles.note}><Text style={styles.noteTitle}>Pre-order details</Text><Text style={styles.noteText}>{product.preorder_note}</Text></View>
        )}
        {message && <Text style={styles.message}>{message}</Text>}
        <View style={styles.actions}>
          <Pressable
            disabled={unavailable}
            style={[styles.primaryButton, { backgroundColor: accent }, unavailable && styles.disabled]}
            onPress={() => {
              if (!profile) navigation.navigate("Profile");
              else setCheckoutVisible(true);
            }}
          >
            <Text style={styles.primaryText}>{product.is_preorder ? "Pre-order now" : "Buy now"}</Text>
          </Pressable>
          <Pressable style={styles.secondaryButton} onPress={() => void saveLater()}>
            <Text style={[styles.secondaryText, { color: accent }]}>{isSaved ? "♥ Saved for later" : "♡ Buy later"}</Text>
          </Pressable>
        </View>
      </View>
      {selectedVariant && (
        <CheckoutModal
          visible={checkoutVisible}
          product={product}
          variant={selectedVariant}
          onClose={() => setCheckoutVisible(false)}
        />
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  loading: { marginVertical: 35 },
  back: { fontWeight: "700", marginBottom: 12 },
  mainImage: { height: 350, borderRadius: 18, overflow: "hidden", backgroundColor: "#eee9dc" },
  image: { width: "100%", height: "100%" },
  imagePlaceholder: { flex: 1, justifyContent: "center", alignItems: "center" },
  preorderBadge: { position: "absolute", left: 12, top: 12, color: "#fff", fontSize: 11, fontWeight: "700", overflow: "hidden", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16 },
  thumbnails: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  thumbnail: { width: 56, height: 56, borderRadius: 10, borderWidth: 2, borderColor: "transparent", overflow: "hidden" },
  thumbnailImage: { width: "100%", height: "100%" },
  productInfo: { paddingTop: 22 },
  eyebrow: { fontSize: 10, fontWeight: "700", letterSpacing: 1, textTransform: "uppercase", marginBottom: 7 },
  title: { color: palette.ink, fontSize: 31, lineHeight: 37, fontWeight: "700" },
  price: { color: palette.ink, fontSize: 20, fontWeight: "700", marginTop: 9 },
  description: { color: "#625f57", lineHeight: 22, marginTop: 14 },
  options: { gap: 11, marginTop: 23 },
  label: { color: palette.ink, fontSize: 14, fontWeight: "700" },
  optionChips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  optionChip: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: palette.line, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: palette.surface },
  colorDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1, borderColor: "rgba(0,0,0,0.12)", marginRight: 6 },
  optionText: { color: palette.ink, fontSize: 12 },
  outText: { color: palette.danger, fontSize: 11 },
  stock: { fontSize: 12, fontWeight: "700" },
  note: { padding: 14, marginTop: 15, backgroundColor: palette.soft, borderRadius: 12, gap: 5 },
  noteTitle: { color: palette.ink, fontWeight: "700" },
  noteText: { color: palette.muted, lineHeight: 18, fontSize: 12 },
  message: { color: palette.muted, marginTop: 12 },
  actions: { gap: 9, marginTop: 23, marginBottom: 18 },
  primaryButton: { minHeight: 49, borderRadius: 25, alignItems: "center", justifyContent: "center" },
  primaryText: { color: "#fff", fontWeight: "700" },
  secondaryButton: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  secondaryText: { fontWeight: "700" },
  disabled: { opacity: 0.5 },
  muted: { color: palette.muted },
});
