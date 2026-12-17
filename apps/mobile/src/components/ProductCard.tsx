import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import type { Product } from "@small-shop/shared";
import { formatMoney, isAnyVariantInStock, getStockLabel } from "@small-shop/shared";
import { getImageUrl } from "../lib/images";
import { useStore } from "../context/StoreProvider";
import { palette } from "../theme";

export function ProductCard({
  product,
  accent,
  onPress,
}: {
  product: Product;
  accent: string;
  onPress: () => void;
}) {
  const { settings } = useStore();
  const image = getImageUrl(product.main_image || product.variants.flatMap((variant) => variant.images)[0]);
  const stockLabel = getStockLabel(isAnyVariantInStock(product.variants));
  const available = stockLabel !== "Out of Stock";

  return (
    <Pressable onPress={onPress} style={styles.card}>
      <View style={styles.imageWrap}>
        {image
          ? <Image source={{ uri: image }} style={styles.image} resizeMode="cover" />
          : <View style={styles.placeholder}><Text style={styles.placeholderText}>A shop favorite</Text></View>}
        {product.is_preorder && (
          <View style={[styles.badge, { backgroundColor: accent }]}>
            <Text style={styles.badgeText}>Pre-order</Text>
          </View>
        )}
      </View>
      <View style={styles.content}>
        <Text numberOfLines={2} style={styles.name}>{product.name}</Text>
        <Text style={styles.code}>{product.item_code}</Text>
        <View style={styles.footer}>
          <Text style={styles.price}>{formatMoney(product.price, settings?.currency_unit)}</Text>
          <Text style={[styles.stock, { color: available ? palette.success : palette.danger }]}>
            {stockLabel}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, minWidth: 0, backgroundColor: palette.surface, borderRadius: 15, overflow: "hidden", borderWidth: 1, borderColor: palette.line },
  imageWrap: { aspectRatio: 0.94, backgroundColor: "#eee9dc" },
  image: { width: "100%", height: "100%" },
  placeholder: { flex: 1, alignItems: "center", justifyContent: "center", padding: 10 },
  placeholderText: { color: "#8c8270", fontSize: 13, textAlign: "center" },
  badge: { position: "absolute", left: 8, top: 8, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 15 },
  badgeText: { color: "#fff", fontSize: 10, fontWeight: "700" },
  content: { padding: 10 },
  name: { color: palette.ink, fontSize: 16, lineHeight: 20, fontWeight: "700", minHeight: 40 },
  code: { color: palette.muted, fontSize: 11, marginTop: 3 },
  footer: { marginTop: 9, gap: 5 },
  price: { color: palette.ink, fontSize: 14, fontWeight: "700" },
  stock: { fontSize: 11, fontWeight: "700" },
});
