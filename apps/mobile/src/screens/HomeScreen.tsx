import { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useFocusEffect } from "@react-navigation/native";
import { groupProductsByCategory, HERO_PRODUCT_LIMIT } from "@small-shop/shared";
import { Page } from "../components/Page";
import { ProductCard } from "../components/ProductCard";
import { useStore } from "../context/StoreProvider";
import type { RootStackParamList } from "../lib/types";
import { palette } from "../theme";

type Props = NativeStackScreenProps<RootStackParamList, "Home">;

function randomProducts<T>(items: T[], count: number): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
  }
  return shuffled.slice(0, count);
}

export function HomeScreen({ navigation }: Props) {
  const { products, settings, search, loading, error, refreshCatalog } = useStore();
  const [shuffle, setShuffle] = useState(0);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollPosition = useRef(0);
  const randomHeroes = useMemo(() => randomProducts(products, HERO_PRODUCT_LIMIT), [products, shuffle]);
  const accent = settings?.accent_color ?? "#2563eb";

  useFocusEffect(
    useCallback(() => {
      const restorePosition = scrollPosition.current;
      const timeout = setTimeout(() => {
        scrollRef.current?.scrollTo({ y: restorePosition, animated: false });
      }, 0);
      return () => clearTimeout(timeout);
    }, []),
  );

  const visibleProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return products;
    return products.filter((product) =>
      [product.name, product.item_code, product.category].some((value) =>
        value.toLowerCase().includes(query)
      )
    );
  }, [products, search]);

  const heroProducts = useMemo(() => {
    switch (settings?.hero_mode) {
      case "random":
        return randomHeroes;
      case "popular":
        return [...products]
          .sort((a, b) => b.sold_count - a.sold_count || b.view_count - a.view_count)
          .slice(0, HERO_PRODUCT_LIMIT);
      case "manual":
      default:
        return products.filter((product) => product.is_hero)
          .sort((a, b) => a.hero_order - b.hero_order)
          .slice(0, HERO_PRODUCT_LIMIT);
    }
  }, [products, randomHeroes, settings?.hero_mode]);

  const productRows = (items: typeof products) => {
    const rows: Array<typeof products> = [];
    for (let index = 0; index < items.length; index += 2) rows.push(items.slice(index, index + 2));
    return rows;
  };

  const renderGrid = (items: typeof products, keyPrefix: string) => (
    <View style={styles.grid}>
      {productRows(items).map((row, rowIndex) => (
        <View style={styles.gridRow} key={`${keyPrefix}-${rowIndex}`}>
          {row.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              accent={accent}
              onPress={() => navigation.navigate("Product", { productId: product.id })}
            />
          ))}
          {row.length === 1 && <View style={styles.gridSpacer} />}
        </View>
      ))}
    </View>
  );

  return (
    <Page
      scrollRef={scrollRef}
      onScroll={(event) => {
        scrollPosition.current = event.nativeEvent.contentOffset.y;
      }}
    >
      {loading && products.length === 0 && <ActivityIndicator color={accent} style={styles.loading} />}
      {error && products.length === 0 && (
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable onPress={() => void refreshCatalog()}><Text style={{ color: accent, fontWeight: "700" }}>Try again</Text></Pressable>
        </View>
      )}
      {!loading && products.length === 0 && !error && (
        <View style={styles.empty}>
          <Text style={[styles.eyebrow, { color: accent }]}>A little something for you</Text>
          <Text style={styles.title}>Your shop is getting ready.</Text>
          <Text style={styles.muted}>Check back soon for new favorites.</Text>
        </View>
      )}
      {heroProducts.length > 0 && (
        <View style={styles.heroSection}>
          <View style={styles.sectionTitleRow}>
            <View style={styles.heading}>
              <Text style={styles.eyebrow}>A little something for you</Text>
              <Text style={styles.title}>Find your new favorite.</Text>
            </View>
            {settings?.hero_mode === "random" && (
              <Pressable onPress={() => setShuffle((current) => current + 1)}>
                <Text style={[styles.shuffle, { color: accent }]}>Shuffle ↻</Text>
              </Pressable>
            )}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.heroScroll}>
            {heroProducts.map((product) => (
              <View key={product.id} style={styles.heroCard}>
                <ProductCard
                  product={product}
                  accent={accent}
                  onPress={() => navigation.navigate("Product", { productId: product.id })}
                />
              </View>
            ))}
          </ScrollView>
        </View>
      )}
      <View style={styles.catalog}>
        <View style={styles.sectionTitleRow}>
          <View>
            <Text style={[styles.eyebrow, { color: accent }]}>{search ? "Search results" : "Made for everyday"}</Text>
            <Text style={styles.title}>{search ? `Results for “${search}”` : "The shop"}</Text>
          </View>
          <Text style={styles.muted}>{visibleProducts.length} items</Text>
        </View>
        {visibleProducts.length === 0 ? (
          <Text style={styles.muted}>No products found. Try a different search.</Text>
        ) : settings?.home_layout === "category" && !search ? (
          groupProductsByCategory(visibleProducts).map(([category, items]) => (
            <View key={category} style={styles.categorySection}>
              <View style={styles.sectionTitleRow}>
                <Text style={styles.categoryTitle}>{category}</Text>
                <Text style={styles.muted}>{items.length} items</Text>
              </View>
              {renderGrid(items, category)}
            </View>
          ))
        ) : renderGrid(visibleProducts, "all")}
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  loading: { marginVertical: 36 },
  heroSection: { marginBottom: 27 },
  sectionTitleRow: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 8, marginBottom: 15 },
  heading: { flex: 1 },
  eyebrow: { color: "#2563eb", fontSize: 10, fontWeight: "700", letterSpacing: 1.4, textTransform: "uppercase", marginBottom: 6 },
  title: { color: palette.ink, fontSize: 28, lineHeight: 34, fontWeight: "700", letterSpacing: -0.5 },
  shuffle: { fontSize: 12, fontWeight: "700", paddingBottom: 4 },
  heroScroll: { gap: 12, paddingBottom: 4 },
  heroCard: { width: 215 },
  catalog: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.line, paddingTop: 23 },
  grid: { gap: 11 },
  gridRow: { flexDirection: "row", gap: 11 },
  gridSpacer: { flex: 1 },
  categorySection: { marginTop: 22 },
  categoryTitle: { color: palette.ink, fontSize: 20, fontWeight: "700" },
  muted: { color: palette.muted, fontSize: 12 },
  empty: { alignItems: "center", paddingVertical: 44, gap: 8 },
  errorCard: { backgroundColor: "#f7e5e2", padding: 16, borderRadius: 14, gap: 12 },
  errorText: { color: palette.danger, lineHeight: 19 },
});
