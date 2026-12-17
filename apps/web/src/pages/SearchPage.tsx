import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ColorSchemeToggle } from "../components/Header";
import { ProductCard } from "../components/ProductCard";
import { useStore } from "../lib/store";

export function SearchPage({ darkMode, onToggleColorScheme }: { darkMode: boolean; onToggleColorScheme: () => void }) {
  const { products, search, setSearch, settings } = useStore();
  const query = search.trim().toLowerCase();
  const results = useMemo(() => {
    if (!query) return [];
    return products.filter((product) =>
      [product.name, product.item_code, product.category].some((value) =>
        value.toLowerCase().includes(query)
      )
    );
  }, [products, query]);

  return (
    <>
      <header className="search-page-header">
        <Link className="search-back-link" to="/" aria-label="Back to shop">←</Link>
        <label className="search-page-input">
          <span aria-hidden="true">⌕</span>
          <input
            autoFocus
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search products"
            aria-label="Search products"
          />
          {search && (
            <button type="button" aria-label="Clear search" onClick={() => setSearch("")}>
              Clear
            </button>
          )}
        </label>
        {settings?.allow_dark_mode && <ColorSchemeToggle darkMode={darkMode} onToggle={onToggleColorScheme} />}
      </header>
      <main className="page search-page">
        <h1 className="sr-only">Search the shop</h1>
        {!query ? (
          <p className="search-page-hint muted">Enter a product name, item code, or category.</p>
        ) : results.length === 0 ? (
          <div className="empty-state">
            <span aria-hidden="true">✳</span>
            <h2>No products found</h2>
            <p>Try a different name, item code, or category.</p>
          </div>
        ) : (
          <>
            <p className="search-result-count muted">{results.length} {results.length === 1 ? "item" : "items"} found</p>
            <div className="product-grid">
              {results.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                />
              ))}
            </div>
          </>
        )}
      </main>
    </>
  );
}
