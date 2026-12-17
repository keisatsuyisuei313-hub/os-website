import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { formatMoney } from "@small-shop/shared";
import { CheckoutDialog } from "../components/CheckoutDialog";
import { StockLabel } from "../components/ProductCard";
import { getImageUrl } from "../lib/images";
import { useStore } from "../lib/store";
import { getSupabase } from "../lib/supabase";
import type { ProductVariant } from "../lib/types";

export function ProductPage() {
  const { id } = useParams();
  const { products, settings, profile, session, loading, toggleSavedProduct } = useStore();
  const navigate = useNavigate();
  const product = products.find((item) => item.id === id);
  const viewedId = useRef("");
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [selectedImage, setSelectedImage] = useState("");
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id || viewedId.current === id) return;
    viewedId.current = id;
    void getSupabase().rpc("increment_product_view", { product_id: id })
      .then(({ error: viewError }) => {
        if (viewError) console.error("Could not record product view", viewError);
      });
  }, [id]);

  useEffect(() => {
    if (!product) return;
    setSelectedVariantId(product.variants[0]?.id ?? "");
    setSelectedImage(product.main_image || product.variants[0]?.images[0] || "");
  }, [product?.id]);

  const selectedVariant = product?.variants.find((variant) => variant.id === selectedVariantId);
  const images = [...new Set([
    product?.main_image,
    ...(product?.variants.flatMap((variant) => variant.images) ?? []),
  ].filter((image): image is string => Boolean(image)))];
  const isSaved = Boolean(product && profile?.saved_product_ids.includes(product.id));
  const imageUrl = getImageUrl(selectedImage);

  if (!product) {
    if (loading) return <div className="page"><p className="muted">Loading product…</p></div>;
    return (
      <div className="page empty-state">
        <h1>We can’t find that item.</h1>
        <Link className="button" to="/">Back to the shop</Link>
      </div>
    );
  }

  const chooseVariant = (variant: ProductVariant) => {
    setSelectedVariantId(variant.id);
    setSelectedImage(variant.images[0] || product.main_image || "");
  };

  const saveForLater = async () => {
    if (!profile) {
      navigate(`/profile?next=${encodeURIComponent(`/products/${product.id}`)}`);
      return;
    }
    try {
      await toggleSavedProduct(product.id);
      setError(null);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not update your saved items.");
    }
  };

  const unavailable = selectedVariant
    ? !selectedVariant.is_in_stock
    : true;

  return (
    <div className="page product-detail-page">
      <Link to="/" className="back-link">← Back to the shop</Link>
      <div className="product-detail">
        <section className="product-gallery" aria-label="Product images">
          <div className="main-product-image">
            {imageUrl
              ? <img src={imageUrl} alt={`${product.name}${selectedVariant ? ` in ${selectedVariant.color_name}` : ""}`} />
              : <span className="image-placeholder">A lovely little detail</span>}
            {product.is_preorder && <span className="badge preorder-badge">Pre-order</span>}
          </div>
          {images.length > 1 && (
            <div className="thumbnail-row">
              {images.map((image, index) => {
                const url = getImageUrl(image);
                if (!url) return null;
                return (
                  <button
                    className={`thumbnail ${image === selectedImage ? "is-selected" : ""}`}
                    key={`${image}-${index}`}
                    onClick={() => setSelectedImage(image)}
                    aria-label={`View image ${index + 1}`}
                  >
                    <img src={url} alt="" />
                  </button>
                );
              })}
            </div>
          )}
        </section>
        <section className="product-detail-info">
          <span className="eyebrow">{product.category} · {product.item_code}</span>
          <h1>{product.name}</h1>
          <p className="detail-price">{formatMoney(product.price, settings?.currency_unit)}</p>
          <p className="detail-description">{product.description || "A thoughtful pick from our shop."}</p>
          {product.variants.length > 0 && (
            <div className="variant-picker">
              <div className="field-label">Choose an option
                {selectedVariant && <span className="muted"> · {selectedVariant.color_name}</span>}
              </div>
              <div className="swatch-list">
                {product.variants.map((variant) => (
                  <button
                    key={variant.id}
                    className={`swatch ${variant.id === selectedVariantId ? "is-selected" : ""}`}
                    onClick={() => chooseVariant(variant)}
                  >
                    {variant.color_hex && (
                      <span className="swatch-color" style={{ backgroundColor: variant.color_hex }} />
                    )}
                    {variant.color_name}
                    {!variant.is_in_stock && <small> · out</small>}
                  </button>
                ))}
              </div>
              {selectedVariant && <StockLabel product={{ ...product, variants: [selectedVariant] }} />}
            </div>
          )}
          {product.is_preorder && product.preorder_note && (
            <div className="note-box"><strong>Pre-order details</strong><p>{product.preorder_note}</p></div>
          )}
          {error && <p className="inline-error" role="alert">{error}</p>}
          <div className="detail-actions">
            <button className="button" disabled={unavailable} onClick={() => {
              if (!session) {
                navigate(`/profile?next=${encodeURIComponent(`/products/${product.id}`)}`);
                return;
              }
              setCheckoutOpen(true);
            }}>
              {product.is_preorder ? "Pre-order now" : "Buy now"}
            </button>
            <button className="button button-outline" onClick={() => void saveForLater()}>
              {isSaved ? "♥ Saved for later" : "♡ Buy later"}
            </button>
          </div>
          {!session && <p className="muted">Sign in to save items and place an order.</p>}
        </section>
      </div>
      {checkoutOpen && selectedVariant && (
        <CheckoutDialog
          product={product}
          variant={selectedVariant}
          onClose={() => setCheckoutOpen(false)}
        />
      )}
    </div>
  );
}
