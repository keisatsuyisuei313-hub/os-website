import { useEffect, useState } from "react";
import {
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { getPaymentOptions, type Product, type ProductVariant } from "@small-shop/shared";
import { useStore } from "../context/StoreProvider";
import { getMobileSupabase, mobileConfig } from "../lib/supabase";
import { palette } from "../theme";

export function CheckoutModal({
  visible,
  product,
  variant,
  onClose,
}: {
  visible: boolean;
  product: Product;
  variant: ProductVariant;
  onClose: () => void;
}) {
  const { profile, settings } = useStore();
  const options = getPaymentOptions(settings?.payment_options);
  const [paymentMethod, setPaymentMethod] = useState(options[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkoutStep, setCheckoutStep] = useState<"details" | "payment" | "review">("details");
  const [customerName, setCustomerName] = useState(profile?.full_name ?? "");
  const [phoneNumber, setPhoneNumber] = useState(profile?.phone_number ?? "");
  const [deliveryAddress, setDeliveryAddress] = useState(profile?.delivery_address ?? "");
  const selected = options.find((option) => option.id === paymentMethod);
  const isCod = selected?.id.toLowerCase() === "cod"
    || selected?.label.toLowerCase().includes("cash on delivery");
  const accent = settings?.accent_color ?? "#2563eb";

  useEffect(() => {
    if (!visible) return;
    setCheckoutStep("details");
    setCustomerName(profile?.full_name ?? "");
    setPhoneNumber(profile?.phone_number ?? "");
    setDeliveryAddress(profile?.delivery_address ?? "");
  }, [visible, profile?.full_name, profile?.phone_number, profile?.delivery_address]);

  const createOrder = async () => {
    if (!profile) {
      setError("Sign in with your email and password before placing an order.");
      return;
    }
    if (!selected) {
      setError("Choose a payment method.");
      return;
    }
    if (!customerName.trim() || !phoneNumber.trim() || !deliveryAddress.trim()) {
      setError("Enter your name, phone number, and delivery address.");
      return;
    }
    const username = settings?.admin_telegram_username?.replace(/^@/, "").trim();
    if (!username) {
      setError("The shop has not configured a Telegram contact yet.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const { data, error: orderError } = await getMobileSupabase()
        .from("orders")
        .insert({
          user_id: profile.id,
          product_id: product.id,
          variant_id: variant.id,
          payment_method: selected.label,
          customer_name: customerName.trim(),
          phone_number: phoneNumber.trim(),
          delivery_address: deliveryAddress.trim(),
        })
        .select("order_code")
        .single();
      if (orderError) throw orderError;
      const { error: contactError } = await getMobileSupabase()
        .from("profiles")
        .update({
          full_name: customerName.trim(),
          phone_number: phoneNumber.trim(),
          delivery_address: deliveryAddress.trim(),
        })
        .eq("id", profile.id);
      if (contactError) throw contactError;
      const productLink = mobileConfig.storeUrl
        ? `${mobileConfig.storeUrl.replace(/\/+$/, "")}/products/${product.id}`
        : `${product.name} (${product.item_code}, ${product.id})`;
      const adminOrderLink = mobileConfig.storeUrl
        ? `${mobileConfig.storeUrl.replace(/\/+$/, "")}/admin?order=${encodeURIComponent(data.order_code)}`
        : null;
      const message = [
        `Order Code: ${data.order_code}`,
        `Product Name: ${product.name} (${product.item_code})`,
        `Customer Name: ${customerName.trim()}`,
        `Option: ${variant.color_name}`,
        `Payment: ${selected.label}`,
        `Phone: ${phoneNumber.trim()}`,
        `Delivery address: ${deliveryAddress.trim()}`,
        adminOrderLink
          ? `For Admin: ${adminOrderLink}`
          : `For Admin: ${data.order_code}`,
        "",
        `Product: ${productLink}`,
      ].join("\n");
      const telegramUrl = `https://t.me/${encodeURIComponent(username)}?text=${encodeURIComponent(message)}`;
      await Linking.openURL(telegramUrl);
      onClose();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not create or open this order.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={[styles.eyebrow, { color: accent }]}>
            Step {checkoutStep === "details" ? "1" : checkoutStep === "payment" ? "2" : "3"} of 3
          </Text>
          <Text style={styles.title}>
            {checkoutStep === "details" ? "Delivery information" : checkoutStep === "payment" ? "Choose how to pay" : "Review & send"}
          </Text>
          <Text style={styles.subtitle}>{product.name} · {variant.color_name}</Text>
          {checkoutStep === "details" && (
            <View style={styles.contactFields}>
              <Text style={styles.fieldLabel}>Customer name</Text>
              <TextInput value={customerName} onChangeText={setCustomerName} placeholder="Full name" autoComplete="name" style={styles.input} />
              <Text style={styles.fieldLabel}>Phone number</Text>
              <TextInput value={phoneNumber} onChangeText={setPhoneNumber} placeholder="+95..." keyboardType="phone-pad" autoComplete="tel" style={styles.input} />
              <Text style={styles.fieldLabel}>Delivery address</Text>
              <TextInput value={deliveryAddress} onChangeText={setDeliveryAddress} placeholder="House, street, township, city" autoComplete="street-address" multiline style={[styles.input, styles.addressInput]} />
            </View>
          )}
          {checkoutStep === "payment" && (
            <>
              <ScrollView style={styles.options}>
                {options.map((option) => (
                  <Pressable key={option.id} onPress={() => setPaymentMethod(option.id)} style={[styles.option, paymentMethod === option.id && { borderColor: accent }]}>
                    <View style={[styles.radio, paymentMethod === option.id && { borderColor: accent }]}>
                      {paymentMethod === option.id && <View style={[styles.radioDot, { backgroundColor: accent }]} />}
                    </View>
                    <View style={styles.optionText}>
                      <Text style={styles.optionLabel}>{option.label}</Text>
                      {option.instructions && <Text style={styles.optionHint}>{option.instructions}</Text>}
                    </View>
                  </Pressable>
                ))}
                {options.length === 0 && <Text style={styles.error}>No payment methods are configured.</Text>}
              </ScrollView>
              {isCod && settings?.cod_note && (
                <View style={styles.note}>
                  <Text style={styles.noteTitle}>Cash on delivery</Text>
                  <Text style={styles.noteText}>{settings.cod_note}</Text>
                </View>
              )}
            </>
          )}
          {checkoutStep === "review" && (
            <View style={styles.review}>
              <Text style={styles.reviewLine}><Text style={styles.reviewLabel}>Customer: </Text>{customerName.trim()}</Text>
              <Text style={styles.reviewLine}><Text style={styles.reviewLabel}>Phone: </Text>{phoneNumber.trim()}</Text>
              <Text style={styles.reviewLine}><Text style={styles.reviewLabel}>Address: </Text>{deliveryAddress.trim()}</Text>
              <Text style={styles.reviewLine}><Text style={styles.reviewLabel}>Payment: </Text>{selected?.label ?? paymentMethod}</Text>
              <Text style={styles.reviewHint}>Confirm below to create the order and open Telegram. Review the message, then tap Send.</Text>
            </View>
          )}
          {error && <Text style={styles.error}>{error}</Text>}
          <View style={styles.actions}>
            {checkoutStep !== "details" && (
              <Pressable onPress={() => setCheckoutStep(checkoutStep === "review" ? "payment" : "details")} disabled={busy} style={styles.cancelButton}>
                <Text style={styles.cancelText}>Back</Text>
              </Pressable>
            )}
            {checkoutStep === "details" && (
              <Pressable
                onPress={() => { setError(null); setCheckoutStep("payment"); }}
                disabled={!customerName.trim() || !phoneNumber.trim() || !deliveryAddress.trim()}
                style={[styles.confirmButton, { backgroundColor: accent }]}
              >
                <Text style={styles.confirmText}>Continue to payment</Text>
              </Pressable>
            )}
            {checkoutStep === "payment" && (
              <Pressable
                onPress={() => { setError(null); setCheckoutStep("review"); }}
                disabled={!paymentMethod || options.length === 0}
                style={[styles.confirmButton, { backgroundColor: accent }, (!paymentMethod || options.length === 0) && styles.disabled]}
              >
                <Text style={styles.confirmText}>Review order</Text>
              </Pressable>
            )}
            {checkoutStep === "review" && (
              <Pressable
                onPress={() => void createOrder()}
                disabled={busy}
                style={[styles.confirmButton, { backgroundColor: accent }, busy && styles.disabled]}
              >
                <Text style={styles.confirmText}>{busy ? "Creating…" : "Confirm & open Telegram"}</Text>
              </Pressable>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(25,24,21,0.5)" },
  sheet: { maxHeight: "88%", borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: palette.surface, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 26 },
  handle: { width: 42, height: 4, borderRadius: 3, backgroundColor: "#d7d2c8", alignSelf: "center", marginBottom: 18 },
  eyebrow: { color: "#2563eb", fontWeight: "700", fontSize: 10, letterSpacing: 1.3, textTransform: "uppercase" },
  title: { color: palette.ink, fontSize: 25, fontWeight: "700", marginTop: 5 },
  subtitle: { color: palette.muted, marginTop: 5, marginBottom: 17 },
  contactFields: { gap: 7, marginBottom: 12 },
  fieldLabel: { color: palette.ink, fontSize: 12, fontWeight: "700" },
  input: { minHeight: 44, borderWidth: 1, borderColor: palette.line, borderRadius: 10, backgroundColor: "#fff", color: palette.ink, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13 },
  addressInput: { minHeight: 70, textAlignVertical: "top" },
  options: { maxHeight: 240 },
  option: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: palette.line, borderRadius: 13, padding: 12, marginBottom: 8 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: "#aaa49a", alignItems: "center", justifyContent: "center" },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  optionText: { flex: 1, gap: 3 },
  optionLabel: { color: palette.ink, fontWeight: "700" },
  optionHint: { color: palette.muted, fontSize: 12, lineHeight: 16 },
  note: { padding: 13, borderRadius: 12, backgroundColor: "#f0ede5", marginVertical: 8 },
  noteTitle: { color: palette.ink, fontWeight: "700", marginBottom: 4 },
  noteText: { color: palette.muted, fontSize: 12, lineHeight: 17 },
  review: { gap: 8, marginTop: 4, padding: 12, borderWidth: 1, borderColor: palette.line, borderRadius: 12 },
  reviewLine: { color: palette.ink, fontSize: 13, lineHeight: 19 },
  reviewLabel: { color: palette.muted, fontWeight: "700" },
  reviewHint: { color: palette.muted, fontSize: 12, lineHeight: 17, marginTop: 4 },
  error: { color: palette.danger, fontSize: 12, marginVertical: 8 },
  actions: { gap: 9, marginTop: 13 },
  cancelButton: { alignItems: "center", paddingVertical: 11 },
  cancelText: { color: palette.muted, fontWeight: "700" },
  confirmButton: { minHeight: 48, borderRadius: 24, justifyContent: "center", alignItems: "center", paddingHorizontal: 15 },
  confirmText: { color: "#fff", fontWeight: "700", textAlign: "center", fontSize: 13 },
  disabled: { opacity: 0.55 },
});
