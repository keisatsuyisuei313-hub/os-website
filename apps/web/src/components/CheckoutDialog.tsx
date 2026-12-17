import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useStore } from "../lib/store";
import { getSupabase } from "../lib/supabase";
import { getPaymentOptions, type Product, type ProductVariant } from "../lib/types";

export function CheckoutDialog({
  product,
  variant,
  onClose,
}: {
  product: Product;
  variant: ProductVariant;
  onClose: () => void;
}) {
  const { profile, settings, session } = useStore();
  const navigate = useNavigate();
  const options = getPaymentOptions(settings?.payment_options);
  const [paymentMethod, setPaymentMethod] = useState(options[0]?.id ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkoutStep, setCheckoutStep] = useState<"details" | "payment" | "review">("details");
  const [customerName, setCustomerName] = useState(profile?.full_name ?? "");
  const [phoneNumber, setPhoneNumber] = useState(profile?.phone_number ?? "");
  const [deliveryAddress, setDeliveryAddress] = useState(profile?.delivery_address ?? "");
  const selectedOption = options.find((option) => option.id === paymentMethod);
  const isCod = selectedOption?.id.toLowerCase() === "cod"
    || selectedOption?.label.toLowerCase().includes("cash on delivery");

  const submitOrder = async () => {
    if (!session || !profile) {
      navigate(`/profile?next=${encodeURIComponent(`/products/${product.id}`)}`);
      return;
    }
    if (!paymentMethod) {
      setError("Choose a payment method to continue.");
      return;
    }
    if (!customerName.trim() || !phoneNumber.trim() || !deliveryAddress.trim()) {
      setError("Enter your name, phone number, and delivery address.");
      return;
    }
    const telegramUsername = settings?.admin_telegram_username?.replace(/^@/, "").trim();
    if (!telegramUsername) {
      setError("The shop has not configured its Telegram contact yet.");
      return;
    }

    const popup = window.open("about:blank", "_blank");
    setSubmitting(true);
    setError(null);
    try {
      const { data, error: orderError } = await getSupabase()
        .from("orders")
        .insert({
          user_id: profile.id,
          product_id: product.id,
          variant_id: variant.id,
          payment_method: selectedOption?.label ?? paymentMethod,
          customer_name: customerName.trim(),
          phone_number: phoneNumber.trim(),
          delivery_address: deliveryAddress.trim(),
        })
        .select("order_code")
        .single();
      if (orderError) throw orderError;
      const { error: contactError } = await getSupabase()
        .from("profiles")
        .update({
          full_name: customerName.trim(),
          phone_number: phoneNumber.trim(),
          delivery_address: deliveryAddress.trim(),
        })
        .eq("id", profile.id);
      if (contactError) throw contactError;
      const adminOrderUrl = new URL("/admin", window.location.origin);
      adminOrderUrl.searchParams.set("order", data.order_code);
      const text = [
        `Order Code: ${data.order_code}`,
        `Product Name: ${product.name} (${product.item_code})`,
        `Customer Name: ${customerName.trim()}`,
        `Option: ${variant.color_name}`,
        `Payment: ${selectedOption?.label ?? paymentMethod}`,
        `Phone: ${phoneNumber.trim()}`,
        `Delivery address: ${deliveryAddress.trim()}`,
        `For Admin: ${adminOrderUrl.toString()}`,
        "",
        `Product: ${window.location.origin}/products/${product.id}`,
      ].join("\n");
      const telegramUrl = `https://t.me/${encodeURIComponent(telegramUsername)}?text=${encodeURIComponent(text)}`;
      if (popup) popup.location.href = telegramUrl;
      else window.location.assign(telegramUrl);
    } catch (submitError) {
      popup?.close();
      setError(submitError instanceof Error ? submitError.message : "Could not create your order.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="modal checkout-modal" role="dialog" aria-modal="true" aria-labelledby="checkout-title">
        <button className="icon-button modal-close" type="button" onClick={onClose} aria-label="Close">×</button>
        <span className="eyebrow">Step {checkoutStep === "details" ? "1" : checkoutStep === "payment" ? "2" : "3"} of 3</span>
        <h2 id="checkout-title">
          {checkoutStep === "details"
            ? "Delivery information"
            : checkoutStep === "payment"
              ? "Choose how to pay"
              : "Review & send"}
        </h2>
        <p className="muted">{product.name} · {variant.color_name}</p>
        {checkoutStep === "details" && (
          <div className="checkout-contact-fields">
            <label className="field">
              Customer name
              <input type="text" autoComplete="name" maxLength={120} value={customerName} onChange={(event) => setCustomerName(event.target.value)} placeholder="Full name" />
            </label>
            <label className="field">
              Phone number
              <input type="tel" inputMode="tel" autoComplete="tel" maxLength={40} value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} placeholder="+95..." />
            </label>
            <label className="field">
              Delivery address
              <textarea autoComplete="street-address" maxLength={500} rows={3} value={deliveryAddress} onChange={(event) => setDeliveryAddress(event.target.value)} placeholder="House, street, township, city" />
            </label>
          </div>
        )}
        {checkoutStep === "payment" && (
          <>
            {options.length === 0 ? (
              <p className="inline-error">No payment methods are configured. Please contact the shop.</p>
            ) : (
              <fieldset className="payment-options">
                <legend>Payment method</legend>
                {options.map((option) => (
                  <label className="payment-option" key={option.id}>
                    <input type="radio" name="payment" value={option.id} checked={paymentMethod === option.id} onChange={() => setPaymentMethod(option.id)} />
                    <span><strong>{option.label}</strong>{option.instructions && <small>{option.instructions}</small>}</span>
                  </label>
                ))}
              </fieldset>
            )}
            {isCod && settings?.cod_note && (
              <div className="note-box"><strong>Cash on delivery</strong><p>{settings.cod_note}</p></div>
            )}
          </>
        )}
        {checkoutStep === "review" && (
          <div className="checkout-review">
            <div><small>Customer</small><strong>{customerName.trim()}</strong></div>
            <div><small>Phone</small><strong>{phoneNumber.trim()}</strong></div>
            <div><small>Delivery address</small><strong>{deliveryAddress.trim()}</strong></div>
            <div><small>Payment</small><strong>{selectedOption?.label ?? paymentMethod}</strong></div>
            {isCod && settings?.cod_note && (
              <div className="note-box"><strong>Cash on delivery</strong><p>{settings.cod_note}</p></div>
            )}
            <p className="muted">Confirm below to create the order and open Telegram. Review the pre-filled message, then tap Send.</p>
          </div>
        )}
        {error && <p className="inline-error" role="alert">{error}</p>}
        {!session && <p className="muted">Sign in with your email and password before placing an order.</p>}
        <div className="checkout-actions">
          {checkoutStep !== "details" && (
            <button className="button button-outline" type="button" disabled={submitting} onClick={() => setCheckoutStep(checkoutStep === "review" ? "payment" : "details")}>
              Back
            </button>
          )}
          {checkoutStep === "details" && (
            <button className="button button-full" type="button" disabled={!customerName.trim() || !phoneNumber.trim() || !deliveryAddress.trim()} onClick={() => { setError(null); setCheckoutStep("payment"); }}>
              Continue to payment
            </button>
          )}
          {checkoutStep === "payment" && (
            <button className="button" type="button" disabled={!paymentMethod || options.length === 0} onClick={() => { setError(null); setCheckoutStep("review"); }}>
              Review order
            </button>
          )}
          {checkoutStep === "review" && (
            <button className="button" type="button" disabled={submitting} onClick={() => void submitOrder()}>
              {submitting ? "Creating order…" : session ? "Confirm & open Telegram" : "Sign in to continue"}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
