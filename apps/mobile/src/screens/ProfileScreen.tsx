import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { Order, Product } from "@small-shop/shared";
import { Page } from "../components/Page";
import { ProductCard } from "../components/ProductCard";
import { EmailPasswordForm } from "../components/EmailPasswordForm";
import { useStore } from "../context/StoreProvider";
import { getMobileSupabase } from "../lib/supabase";
import type { RootStackParamList } from "../lib/types";
import { palette } from "../theme";

type Props = NativeStackScreenProps<RootStackParamList, "Profile">;

export function ProfileScreen({ navigation }: Props) {
  const { session, profile, profileLoading, products, settings, authError, signOut, updateProfileContact } = useStore();
  const [orders, setOrders] = useState<Order[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [phoneNumber, setPhoneNumber] = useState(profile?.phone_number ?? "");
  const [deliveryAddress, setDeliveryAddress] = useState(profile?.delivery_address ?? "");
  const [savingContact, setSavingContact] = useState(false);
  const accent = settings?.accent_color ?? "#2563eb";

  useEffect(() => {
    if (!profile) {
      setOrders([]);
      return;
    }
    void getMobileSupabase()
      .from("orders")
      .select("id,order_code,user_id,product_id,variant_id,payment_method,status,created_at,confirmed_at,customer_name,phone_number,delivery_address,products(name,item_code),product_variants(color_name)")
      .eq("user_id", profile.id)
      .order("created_at", { ascending: false })
      .then(({ data, error: ordersError }) => {
        if (ordersError) setError(ordersError.message);
        else setOrders((data ?? []) as unknown as Order[]);
      });
  }, [profile]);

  useEffect(() => {
    setPhoneNumber(profile?.phone_number ?? "");
    setDeliveryAddress(profile?.delivery_address ?? "");
  }, [profile?.phone_number, profile?.delivery_address]);

  if (!session) {
    return (
      <Page contentStyle={styles.centered}>
        <Text style={[styles.eyebrow, { color: accent }]}>Your little shop corner</Text>
        <Text style={styles.title}>Keep your favorites close.</Text>
        <Text style={styles.muted}>Sign in to save items for later and keep an eye on your orders.</Text>
        {authError && <Text style={styles.error}>{authError}</Text>}
        <EmailPasswordForm accent={accent} />
      </Page>
    );
  }
  if (profileLoading) {
    return <Page contentStyle={styles.centered}><ActivityIndicator color={accent} /><Text style={styles.muted}>Loading your profile…</Text></Page>;
  }

  const savedProducts = products.filter((product) =>
    profile?.saved_product_ids.includes(product.id)
  );
  const rows: Product[][] = [];
  for (let index = 0; index < savedProducts.length; index += 2) {
    rows.push(savedProducts.slice(index, index + 2));
  }

  const saveContact = async () => {
    setSavingContact(true);
    setError(null);
    try {
      await updateProfileContact(phoneNumber, deliveryAddress);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save delivery details.");
    } finally {
      setSavingContact(false);
    }
  };

  return (
    <Page>
      <View style={styles.profileHeading}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.eyebrow, { color: accent }]}>Your account</Text>
          <Text style={styles.title}>Hello{profile?.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}.</Text>
          <Text style={styles.muted}>{profile?.email ?? session.user.email}</Text>
        </View>
        <Pressable onPress={() => void signOut().catch((signOutError: unknown) =>
          setError(signOutError instanceof Error ? signOutError.message : "Could not sign out.")
        )}>
          <Text style={[styles.actionText, { color: accent }]}>Sign out</Text>
        </Pressable>
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
      <View style={styles.section}>
        <View style={styles.sectionHeading}>
          <View><Text style={[styles.eyebrow, { color: accent }]}>Delivery details</Text><Text style={styles.sectionTitle}>Address & Phone</Text></View>
        </View>
        <Text style={styles.fieldLabel}>Phone number</Text>
        <TextInput
          value={phoneNumber}
          onChangeText={setPhoneNumber}
          placeholder="+95..."
          keyboardType="phone-pad"
          autoComplete="tel"
          style={styles.input}
        />
        <Text style={styles.fieldLabel}>Delivery address</Text>
        <TextInput
          value={deliveryAddress}
          onChangeText={setDeliveryAddress}
          placeholder="House, street, township, city"
          autoComplete="street-address"
          multiline
          style={[styles.input, styles.addressInput]}
        />
        <Pressable
          onPress={() => void saveContact()}
          disabled={savingContact || !phoneNumber.trim() || !deliveryAddress.trim()}
          style={[styles.saveButton, { backgroundColor: accent }]}
        >
          <Text style={styles.saveButtonText}>{savingContact ? "Saving…" : "Save delivery details"}</Text>
        </Pressable>
      </View>
      <View style={styles.section}>
        <View style={styles.sectionHeading}>
          <View><Text style={[styles.eyebrow, { color: accent }]}>Saved for another day</Text><Text style={styles.sectionTitle}>Buy later</Text></View>
          <Text style={styles.muted}>{savedProducts.length} saved</Text>
        </View>
        {savedProducts.length > 0 ? (
          <View style={styles.grid}>
            {rows.map((row, rowIndex) => (
              <View style={styles.gridRow} key={`saved-${rowIndex}`}>
                {row.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    accent={accent}
                    onPress={() => navigation.navigate("Product", { productId: product.id })}
                  />
                ))}
                {row.length === 1 && <View style={{ flex: 1 }} />}
              </View>
            ))}
          </View>
        ) : <Text style={styles.muted}>You haven’t saved anything yet. Explore the shop to find a favorite.</Text>}
      </View>
      <View style={styles.section}>
        <View style={styles.sectionHeading}>
          <View><Text style={[styles.eyebrow, { color: accent }]}>Your purchases</Text><Text style={styles.sectionTitle}>Orders</Text></View>
          <Text style={styles.muted}>{orders.length} total</Text>
        </View>
        {orders.map((order) => (
          <View key={order.id} style={styles.orderRow}>
            <View style={styles.orderMain}>
              <Text style={styles.orderProduct}>{order.products?.name ?? "Shop item"}</Text>
              <Text style={styles.orderCode}>
                {order.order_code} · {order.products?.item_code ?? "Item removed"}
                {order.product_variants?.color_name ? ` · ${order.product_variants.color_name}` : ""}
              </Text>
              <Text style={styles.muted}>{order.payment_method}</Text>
            </View>
            <Text style={[styles.status, statusColors[order.status]]}>{order.status}</Text>
          </View>
        ))}
        {orders.length === 0 && <Text style={styles.muted}>No orders yet. Your next favorite is waiting in the shop.</Text>}
      </View>
    </Page>
  );
}

const statusColors = StyleSheet.create({
  pending: { color: "#885d13", backgroundColor: "#fff1d2" },
  confirmed: { color: "#28603d", backgroundColor: "#e0f2e7" },
  cancelled: { color: "#a64137", backgroundColor: "#f7e5e2" },
});

const styles = StyleSheet.create({
  centered: { flexGrow: 1, justifyContent: "center", gap: 12 },
  profileHeading: { flexDirection: "row", alignItems: "flex-start", gap: 12, marginBottom: 22 },
  eyebrow: { fontSize: 10, fontWeight: "700", letterSpacing: 1.1, textTransform: "uppercase", marginBottom: 6 },
  title: { color: palette.ink, fontSize: 29, lineHeight: 35, fontWeight: "700", marginBottom: 6 },
  muted: { color: palette.muted, fontSize: 12, lineHeight: 18 },
  actionText: { fontSize: 13, fontWeight: "700", paddingVertical: 6 },
  section: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.line, paddingTop: 21, marginTop: 18, gap: 12 },
  sectionHeading: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginBottom: 3 },
  sectionTitle: { color: palette.ink, fontSize: 21, fontWeight: "700" },
  fieldLabel: { color: palette.ink, fontSize: 12, fontWeight: "700" },
  input: { minHeight: 44, borderWidth: 1, borderColor: palette.line, borderRadius: 10, backgroundColor: "#fff", color: palette.ink, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13 },
  addressInput: { minHeight: 70, textAlignVertical: "top" },
  saveButton: { minHeight: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", marginTop: 4 },
  saveButtonText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  grid: { gap: 10 },
  gridRow: { flexDirection: "row", gap: 10 },
  orderRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 9, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: palette.line },
  orderMain: { flex: 1, gap: 4 },
  orderProduct: { color: palette.ink, fontWeight: "700" },
  orderCode: { color: palette.muted, fontSize: 11 },
  status: { textTransform: "capitalize", overflow: "hidden", borderRadius: 16, paddingHorizontal: 9, paddingVertical: 5, fontSize: 10, fontWeight: "700" },
  error: { color: palette.danger, fontSize: 12, marginBottom: 10 },
});
