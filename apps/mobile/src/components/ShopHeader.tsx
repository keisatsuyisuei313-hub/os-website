import { Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { getImageUrl } from "../lib/images";
import type { RootStackParamList } from "../lib/types";
import { palette } from "../theme";
import { useStore } from "../context/StoreProvider";

export function ShopHeader() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { settings, profile, search, setSearch } = useStore();
  const accent = settings?.accent_color ?? "#2563eb";
  const logo = getImageUrl(settings?.logo_url);

  return (
    <View style={styles.container}>
      <View style={styles.brandRow}>
        {logo
          ? <Image source={{ uri: logo }} style={styles.logo} />
          : <View style={[styles.brandMark, { backgroundColor: accent }]}><Text style={styles.brandMarkText}>S</Text></View>}
        <Text numberOfLines={1} style={styles.brandName}>{settings?.store_name ?? "My Shop"}</Text>
      </View>
      <View style={styles.actionRow}>
        <View style={styles.search}>
          <Text style={styles.searchGlyph}>⌕</Text>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search"
            placeholderTextColor={palette.muted}
            style={styles.searchInput}
            accessibilityLabel="Search products"
          />
        </View>
        <Pressable onPress={() => navigation.navigate("Profile")} style={styles.navButton}>
          <Text style={[styles.navButtonText, { color: accent }]}>Profile</Text>
        </Pressable>
        {profile?.role === "admin" && (
          <Pressable
            onPress={() => navigation.navigate("Admin")}
            style={[styles.adminButton, { backgroundColor: accent }]}
          >
            <Text style={styles.adminButtonText}>Admin</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: palette.surface,
    borderBottomColor: palette.line,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 9, flexShrink: 1 },
  logo: { width: 36, height: 36, borderRadius: 12, backgroundColor: palette.soft },
  brandMark: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  brandMarkText: { color: "#fff", fontSize: 20, fontWeight: "700" },
  brandName: { flexShrink: 1, color: palette.ink, fontSize: 16, fontWeight: "700" },
  actionRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  search: {
    flex: 1,
    minWidth: 105,
    height: 38,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 20,
    backgroundColor: palette.soft,
  },
  searchGlyph: { color: palette.muted, fontSize: 21, marginRight: 5 },
  searchInput: { flex: 1, padding: 0, color: palette.ink, fontSize: 13 },
  navButton: { paddingHorizontal: 5, paddingVertical: 8 },
  navButtonText: { fontWeight: "700", fontSize: 13 },
  adminButton: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18 },
  adminButtonText: { color: "#fff", fontSize: 12, fontWeight: "700" },
});
