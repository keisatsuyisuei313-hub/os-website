import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AdminHeader, Header } from "./components/Header";
import { EmailPasswordForm } from "./components/EmailPasswordForm";
import { useStore, StoreProvider } from "./lib/store";
import { isSupabaseConfigured } from "./lib/supabase";
import { AdminPage } from "./pages/AdminPage";
import { HomePage } from "./pages/HomePage";
import { ProductPage } from "./pages/ProductPage";
import { ProfilePage } from "./pages/ProfilePage";
import { SearchPage } from "./pages/SearchPage";

function AdminRoute() {
  const { session, profile, profileLoading } = useStore();
  const location = useLocation();
  if (!session) {
    return (
      <div className="page auth-page">
        <div className="auth-card">
          <span className="eyebrow">Shop team</span>
          <h1>Admin sign in</h1>
          <p className="muted">Sign in with the email and password for your shop admin account.</p>
          <EmailPasswordForm returnTo={`${location.pathname}${location.search}`} />
        </div>
      </div>
    );
  }
  if (profileLoading || !profile) {
    return <div className="page"><p className="muted">Checking your shop access…</p></div>;
  }
  if (profile.role !== "admin") {
    return (
      <div className="page empty-state">
        <h1>This page is for the shop team.</h1>
        <p className="muted">Your account doesn’t have admin access.</p>
        <Link className="button" to="/">Back to the shop</Link>
      </div>
    );
  }
  return <AdminPage />;
}

function AppShellContent() {
  const { settings, loading, error } = useStore();
  const location = useLocation();
  const isSearchPage = location.pathname === "/search";
  const isAdminRoute = location.pathname.startsWith("/admin");
  const previousScrollKey = useRef<string | null>(null);
  const scrollKey = `${location.pathname}${location.search}`;
  const [prefersDarkMode, setPrefersDarkMode] = useState(
    () => localStorage.getItem("small-shop-color-scheme") === "dark",
  );
  const darkMode = Boolean(settings?.allow_dark_mode && prefersDarkMode);

  useLayoutEffect(() => {
    if (previousScrollKey.current) {
      sessionStorage.setItem(`shop-scroll:${previousScrollKey.current}`, String(window.scrollY));
    }
    previousScrollKey.current = scrollKey;

    const isShopRoute = location.pathname === "/" || location.pathname === "/search";
    if (isShopRoute) {
      const savedScroll = Number(sessionStorage.getItem(`shop-scroll:${scrollKey}`) ?? 0);
      requestAnimationFrame(() => {
        window.scrollTo({ top: savedScroll, left: 0, behavior: "instant" });
      });
      return;
    }
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [scrollKey, location.pathname]);

  useEffect(() => {
    const saveScrollPosition = () => {
      sessionStorage.setItem(`shop-scroll:${scrollKey}`, String(window.scrollY));
    };
    window.addEventListener("scroll", saveScrollPosition, { passive: true });
    return () => window.removeEventListener("scroll", saveScrollPosition);
  }, [scrollKey]);

  useEffect(() => {
    if (!settings) return;
    const color = /^#[\da-f]{6}$/i.test(settings.accent_color)
      ? settings.accent_color
      : "#2563eb";
    document.documentElement.style.setProperty("--accent", color);
    document.title = settings.store_name;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
  }, [settings?.accent_color, settings?.store_name]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.colorScheme = darkMode ? "dark" : "light";
    root.dataset.themePreset = settings?.theme_preset ?? "linen";
    root.dataset.darkThemePreset = settings?.dark_theme_preset ?? "midnight";
    root.dataset.fontPreset = settings?.font_preset ?? "classic";
  }, [darkMode, settings?.dark_theme_preset, settings?.font_preset, settings?.theme_preset]);

  const toggleColorScheme = () => {
    const next = !prefersDarkMode;
    localStorage.setItem("small-shop-color-scheme", next ? "dark" : "light");
    setPrefersDarkMode(next);
  };

  useEffect(() => {
    if (import.meta.env.PROD && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch((registrationError: unknown) => {
        console.error("Could not register the shop service worker", registrationError);
      });
    }
  }, []);

  return (
    <div className="app-shell">
      {isAdminRoute
        ? <AdminHeader darkMode={darkMode} onToggleColorScheme={toggleColorScheme} />
        : !isSearchPage && <Header darkMode={darkMode} onToggleColorScheme={toggleColorScheme} />}
      {error && !settings && !loading && (
        <div className="configuration-alert" role="alert">
          <strong>Store setup needs attention.</strong> {error}
        </div>
      )}
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/search" element={<SearchPage darkMode={darkMode} onToggleColorScheme={toggleColorScheme} />} />
        <Route path="/products/:id" element={<ProductPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/admin/*" element={<AdminRoute />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <footer className="site-footer">
        <span>{settings?.store_name ?? "My Shop"}</span>
        <span>Made with care, for little shops.</span>
      </footer>
    </div>
  );
}

function AppShell() {
  return <BrowserRouter><AppShellContent /></BrowserRouter>;
}

export default function App() {
  if (!isSupabaseConfigured) {
    return (
      <main className="configuration-screen">
        <div className="auth-card">
          <span className="eyebrow">Almost there</span>
          <h1>Connect your shop.</h1>
          <p>Add <code>apps/web/.env</code> using <code>apps/web/.env.example</code>, then restart the dev server.</p>
        </div>
      </main>
    );
  }
  return <StoreProvider><AppShell /></StoreProvider>;
}
