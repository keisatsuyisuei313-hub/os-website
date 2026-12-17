import { Link } from "react-router-dom";
import { getImageUrl } from "../lib/images";
import { useStore } from "../lib/store";

export function ColorSchemeToggle({ darkMode, onToggle }: { darkMode: boolean; onToggle: () => void }) {
  return (
    <button
      className="color-scheme-toggle"
      type="button"
      aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={darkMode}
      onClick={onToggle}
    >
      {darkMode ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" />
        </svg>
      )}
    </button>
  );
}

type HeaderThemeProps = {
  darkMode: boolean;
  onToggleColorScheme: () => void;
};

export function Header({ darkMode, onToggleColorScheme }: HeaderThemeProps) {
  const { settings, search, setSearch } = useStore();
  const logo = getImageUrl(settings?.logo_url);

  return (
    <header className="site-header">
      <Link className="brand" to="/" aria-label={`${settings?.store_name ?? "Shop"} home`}>
        {logo
          ? <img className="brand-logo" src={logo} alt="" />
          : <span className="brand-mark" aria-hidden="true">S</span>}
        <span>{settings?.store_name ?? "My Shop"}</span>
      </Link>
      <nav className="header-actions" aria-label="Main navigation">
        <label className="search-box">
          <span className="search-icon" aria-hidden="true">⌕</span>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search the shop"
            aria-label="Search products"
          />
        </label>
        <Link className="search-mobile-link" to="/search" aria-label="Search products">⌕</Link>
        {settings?.allow_dark_mode && <ColorSchemeToggle darkMode={darkMode} onToggle={onToggleColorScheme} />}
        <Link className="profile-nav-link" to="/profile" aria-label="Profile">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="8" r="4" />
            <path d="M5 21a7 7 0 0 1 14 0" />
          </svg>
        </Link>
      </nav>
    </header>
  );
}

export function AdminHeader({ darkMode, onToggleColorScheme }: HeaderThemeProps) {
  const { settings, profile } = useStore();
  const logo = getImageUrl(settings?.logo_url);
  const storeName = settings?.store_name ?? "My Shop";

  return (
    <header className="admin-topbar">
      <Link className="admin-topbar-brand" to="/" aria-label={`${storeName} storefront`}>
        {logo
          ? <img className="brand-logo" src={logo} alt="" />
          : <span className="brand-mark" aria-hidden="true">S</span>}
        <span className="admin-topbar-brand-copy">
          <strong>{storeName}</strong>
          <small>Merchant workspace</small>
        </span>
      </Link>
      <span className="admin-topbar-badge">Admin</span>
      <nav className="admin-topbar-actions" aria-label="Admin navigation">
        <span className="admin-topbar-user">{profile?.full_name || profile?.email || "Shop team"}</span>
        {settings?.allow_dark_mode && <ColorSchemeToggle darkMode={darkMode} onToggle={onToggleColorScheme} />}
        <Link className="admin-topbar-link" to="/">View shop</Link>
        <Link className="admin-topbar-link admin-topbar-account" to="/profile">Account</Link>
      </nav>
    </header>
  );
}
