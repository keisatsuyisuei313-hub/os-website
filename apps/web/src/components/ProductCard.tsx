import { Link } from "react-router-dom";
import { formatMoney, isAnyVariantInStock } from "@small-shop/shared";
import { getImageUrl, productImage } from "../lib/images";
import { useStore } from "../lib/store";
import type { Product } from "../lib/types";

export function StockLabel({
  product,
}: {
  product: Product;
}) {
  const inStock = isAnyVariantInStock(product.variants);
  return (
    <span className={`stock-label ${inStock ? "is-available" : "is-unavailable"}`}>
      {inStock ? "In Stock" : "Out of Stock"}
    </span>
  );
}

export function ProductCard({
  product,
}: {
  product: Product;
}) {
  const { settings } = useStore();
  const image = getImageUrl(productImage(product));
  return (
    <article className="product-card">
      <Link className="product-card-image" to={`/products/${product.id}`}>
        {image
          ? <img src={image} alt={product.name} loading="lazy" />
          : <span className="image-placeholder">Your next favorite</span>}
        {product.is_preorder && <span className="badge preorder-badge">Pre-order</span>}
      </Link>
      <div className="product-card-content">
        <div className="product-card-heading">
          <Link to={`/products/${product.id}`} className="product-name">
            {product.name}
          </Link>
          <span className="item-code">{product.item_code}</span>
        </div>
        <div className="product-card-footer">
          <strong>{formatMoney(product.price, settings?.currency_unit)}</strong>
          <StockLabel product={product} />
        </div>
      </div>
    </article>
  );
}
