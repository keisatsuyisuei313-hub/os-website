import { useEffect, useMemo, useRef, useState } from "react";
import { HERO_PRODUCT_LIMIT } from "@small-shop/shared";
import { ProductCard } from "../components/ProductCard";
import { useStore } from "../lib/store";
import type { Product } from "../lib/types";

function randomProducts(products: Product[]): Product[] {
  const shuffled = [...products];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
  }
  return shuffled.slice(0, HERO_PRODUCT_LIMIT);
}

export function HomePage() {
  const { products, settings, search } = useStore();
  const [randomHeroes, setRandomHeroes] = useState<Product[]>([]);
  const [activeHeroIndex, setActiveHeroIndex] = useState(0);
  const heroScrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setRandomHeroes(randomProducts(products));
  }, [products]);

  const visibleProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return products;
    return products.filter((product) =>
      [product.name, product.item_code, product.category].some((value) =>
        value.toLowerCase().includes(query)
      )
    );
  }, [products, search]);

  const heroes = useMemo(() => {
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

  const groupedProducts = useMemo(() => {
    const groups = new Map<string, Product[]>();
    visibleProducts.forEach((product) => {
      const current = groups.get(product.category) ?? [];
      groups.set(product.category, [...current, product]);
    });
    return [...groups.entries()];
  }, [visibleProducts]);

  useEffect(() => {
    setActiveHeroIndex(0);
    const scroller = heroScrollerRef.current;
    if (scroller) scroller.scrollTo({ left: 0, behavior: "auto" });
  }, [settings?.hero_mode, heroes.length]);

  const updateActiveHero = () => {
    const scroller = heroScrollerRef.current;
    if (!scroller) return;

    const targetLeft =
      scroller.getBoundingClientRect().left +
      scroller.clientLeft +
      Number.parseFloat(window.getComputedStyle(scroller).paddingLeft);
    let closestIndex = 0;
    let closestDistance = Number.POSITIVE_INFINITY;

    Array.from(scroller.children).forEach((card, index) => {
      const distance = Math.abs(card.getBoundingClientRect().left - targetLeft);
      if (distance < closestDistance) {
        closestIndex = index;
        closestDistance = distance;
      }
    });

    setActiveHeroIndex(closestIndex);
  };

  return (
    <div className="page home-page">
      {heroes.length > 0 && (
        <section className="hero-section">
          <div className="section-heading">
            <div>
              <span className="eyebrow">A little something for you</span>
              <h1>Find your new favorite.</h1>
            </div>
            {settings?.hero_mode === "random" && (
              <button className="button button-quiet" onClick={() => setRandomHeroes(randomProducts(products))}>
                Shuffle picks <span aria-hidden="true">↻</span>
              </button>
            )}
          </div>
          <div className="hero-scroller" ref={heroScrollerRef} onScroll={updateActiveHero}>
            {heroes.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
              />
            ))}
          </div>
          {heroes.length > 1 && (
            <div className="hero-pagination" aria-label="Featured products">
              {heroes.map((product, index) => (
                <button
                  key={product.id}
                  type="button"
                  className={index === activeHeroIndex ? "is-active" : ""}
                  aria-label={`Go to ${product.name}`}
                  aria-current={index === activeHeroIndex ? "true" : undefined}
                  onClick={() => {
                    const scroller = heroScrollerRef.current;
                    const card = scroller?.children[index] as HTMLElement | undefined;
                    if (!scroller || !card) return;
                    const scrollerRect = scroller.getBoundingClientRect();
                    const cardRect = card.getBoundingClientRect();
                    const paddingLeft = Number.parseFloat(window.getComputedStyle(scroller).paddingLeft) || 0;
                    scroller.scrollTo({
                      left: scroller.scrollLeft + cardRect.left - scrollerRect.left - paddingLeft,
                      behavior: "smooth",
                    });
                  }}
                />
              ))}
            </div>
          )}
        </section>
      )}

      <section className="catalog-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">{search ? "Search results" : "Made for everyday"}</span>
            <h2>{search ? `Results for “${search}”` : "The shop"}</h2>
          </div>
          <span className="muted">{visibleProducts.length} {visibleProducts.length === 1 ? "item" : "items"}</span>
        </div>
        {visibleProducts.length === 0 ? (
          <div className="empty-state">
            <span aria-hidden="true">✳</span>
            <h3>No products found</h3>
            <p>Try a different search or check back soon.</p>
          </div>
        ) : settings?.home_layout === "category" && !search ? (
          <div className="category-groups">
            {groupedProducts.map(([category, items]) => (
              <section className="category-group" key={category}>
                <div className="section-heading compact-heading">
                  <h3>{category}</h3>
                  <span className="muted">{items.length} {items.length === 1 ? "item" : "items"}</span>
                </div>
                <div className="product-grid">
                  {items.map((product) => <ProductCard
                    key={product.id}
                    product={product}
                  />)}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="product-grid">
            {visibleProducts.map((product) => <ProductCard
              key={product.id}
              product={product}
            />)}
          </div>
        )}
      </section>
    </div>
  );
}
