import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { EmailPasswordForm } from "../components/EmailPasswordForm";
import { ProductCard } from "../components/ProductCard";
import { getImageUrl } from "../lib/images";
import { useStore } from "../lib/store";
import { getSupabase } from "../lib/supabase";
import type { Order } from "../lib/types";

type ProfileSection = "overview" | "orders" | "addresses" | "payments" | "wishlist" | "settings";

const profileSections: Array<{ id: ProfileSection; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "orders", label: "My orders" },
  { id: "addresses", label: "Address & Phone" },
  { id: "payments", label: "Payment methods" },
  { id: "wishlist", label: "Wishlist" },
  { id: "settings", label: "Account settings" },
];

function initials(name: string, email: string): string {
  const words = (name || email || "Shopper").trim().split(/\s+/);
  return words.slice(0, 2).map((word) => word[0]?.toUpperCase() ?? "").join("");
}

function orderStatusLabel(status: Order["status"]): string {
  if (status === "pending") return "Processing";
  if (status === "confirmed") return "Confirmed";
  return "Cancelled";
}

function OrderStatusBadge({ status }: { status: Order["status"] }) {
  const label = orderStatusLabel(status);
  return (
    <span
      className={`status-pill status-${status} profile-order-status`}
      role="img"
      aria-label={`Order status: ${label}`}
      title={label}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {status === "pending" && (
          <>
            <circle cx="12" cy="12" r="8" />
            <path d="M12 7v5l3 2" />
          </>
        )}
        {status === "confirmed" && (
          <>
            <circle cx="12" cy="12" r="8" />
            <path d="m8.5 12 2.2 2.2 4.8-4.8" />
          </>
        )}
        {status === "cancelled" && (
          <>
            <circle cx="12" cy="12" r="8" />
            <path d="m9 9 6 6m0-6-6 6" />
          </>
        )}
      </svg>
    </span>
  );
}

function formatOrderDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

function OrderCard({ order }: { order: Order }) {
  const image = getImageUrl(order.product_variants?.images?.[0]);
  const productLink = order.product_id && order.products ? `/products/${order.product_id}` : null;

  return (
    <article className="profile-order-card">
      <div className="profile-order-image">
        {image
          ? <img src={image} alt="" loading="lazy" />
          : <span aria-hidden="true">S</span>}
      </div>
      <div className="profile-order-details">
        <div className="profile-order-heading">
          <strong>{order.products?.name ?? "Shop item"}</strong>
        </div>
        <span className="muted">
          {order.order_code}
          {order.product_variants?.color_name ? ` · ${order.product_variants.color_name}` : ""}
        </span>
        <span className="profile-order-date">
          {formatOrderDate(order.created_at)} · {order.payment_method}
        </span>
      </div>
      <div className="profile-order-actions">
        <OrderStatusBadge status={order.status} />
        {productLink && <Link className="profile-order-link" to={productLink}>View item</Link>}
      </div>
    </article>
  );
}

export function ProfilePage() {
  const {
    session,
    profile,
    products,
    signOut,
    loading,
    profileLoading,
    updateProfileName,
    updateProfileContact,
  } = useStore();
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const isPasswordReset = searchParams.get("mode") === "reset";
  const profileId = profile?.id;
  const [activeSection, setActiveSection] = useState<ProfileSection>(
    isPasswordReset ? "settings" : "overview",
  );
  const [nameDraft, setNameDraft] = useState("");
  const [editingName, setEditingName] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [savingName, setSavingName] = useState(false);
  const [nameMessage, setNameMessage] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [phoneDraft, setPhoneDraft] = useState("");
  const [addressDraft, setAddressDraft] = useState("");
  const [savingContact, setSavingContact] = useState(false);
  const [contactMessage, setContactMessage] = useState<string | null>(null);
  const [contactError, setContactError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    setNameDraft(profile?.full_name ?? "");
    setPhoneDraft(profile?.phone_number ?? "");
    setAddressDraft(profile?.delivery_address ?? "");
  }, [profile?.full_name, profile?.phone_number, profile?.delivery_address]);

  useEffect(() => {
    if (!editingName) return;
    const input = nameInputRef.current;
    input?.focus();
    input?.setSelectionRange(input.value.length, input.value.length);
  }, [editingName]);

  useEffect(() => {
    if (!profileId) {
      setOrders([]);
      setOrderError(null);
      setOrdersLoading(false);
      return;
    }

    let active = true;
    setOrdersLoading(true);
    setOrderError(null);
    void (async () => {
      try {
        const { data, error } = await getSupabase()
          .from("orders")
          .select("id,order_code,user_id,product_id,variant_id,payment_method,status,created_at,confirmed_at,customer_name,phone_number,delivery_address,products(name,item_code),product_variants(color_name,images)")
          .eq("user_id", profileId)
          .order("created_at", { ascending: false });
        if (!active) return;
        if (error) setOrderError(error.message);
        else setOrders((data ?? []) as unknown as Order[]);
      } catch (loadError) {
        if (!active) return;
        setOrderError(loadError instanceof Error ? loadError.message : "Could not load your orders.");
      } finally {
        if (active) setOrdersLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [profileId]);

  useEffect(() => {
    const next = searchParams.get("next");
    if (session && next && next.startsWith("/") && next !== "/profile") {
      window.history.replaceState(null, "", "/profile");
      window.location.assign(next);
    }
  }, [session, searchParams]);

  if (loading && !profile && !session) {
    return <div className="page"><p className="muted">Loading your profile…</p></div>;
  }

  if (!session) {
    return (
      <div className="page auth-page">
        <div className="auth-card">
          <span className="eyebrow">Your account</span>
          <h1>Welcome back.</h1>
          <p className="muted">Sign in to see your orders, saved items, and account details.</p>
          <EmailPasswordForm returnTo={location.pathname} />
        </div>
      </div>
    );
  }

  const accountName = profile?.full_name?.trim() || "Shopper";
  const accountEmail = session.user.email ?? profile?.email ?? "";
  const savedProducts = products.filter((product) =>
    profile?.saved_product_ids.includes(product.id)
  );
  const activeOrders = orders.filter((order) => order.status !== "cancelled").length;
  const initialsText = initials(profile?.full_name ?? "", accountEmail);

  const saveName = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingName(true);
    setNameMessage(null);
    setNameError(null);
    try {
      await updateProfileName(nameDraft);
      setEditingName(false);
      setNameMessage("Your name has been updated.");
    } catch (saveError) {
      setNameError(saveError instanceof Error ? saveError.message : "Could not save your name.");
    } finally {
      setSavingName(false);
    }
  };

  const saveContact = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingContact(true);
    setContactMessage(null);
    setContactError(null);
    try {
      await updateProfileContact(phoneDraft, addressDraft);
      setContactMessage("Your delivery details have been saved.");
    } catch (saveError) {
      setContactError(saveError instanceof Error ? saveError.message : "Could not save your delivery details.");
    } finally {
      setSavingContact(false);
    }
  };

  const requestPasswordReset = async () => {
    setPasswordBusy(true);
    setPasswordMessage(null);
    setPasswordError(null);
    try {
      const { error } = await getSupabase().auth.resetPasswordForEmail(accountEmail, {
        redirectTo: `${window.location.origin}/profile?mode=reset`,
      });
      if (error) throw error;
      setPasswordMessage("Check your email for a password reset link.");
    } catch (resetError) {
      setPasswordError(resetError instanceof Error ? resetError.message : "Could not send the reset email.");
    } finally {
      setPasswordBusy(false);
    }
  };

  const updatePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordMessage(null);
    setPasswordError(null);
    if (password !== passwordConfirmation) {
      setPasswordError("Passwords do not match.");
      return;
    }
    setPasswordBusy(true);
    try {
      const { error } = await getSupabase().auth.updateUser({ password });
      if (error) throw error;
      setPasswordMessage("Your password has been updated.");
      setPassword("");
      setPasswordConfirmation("");
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("mode");
      setSearchParams(nextParams, { replace: true });
    } catch (updateError) {
      setPasswordError(updateError instanceof Error ? updateError.message : "Could not update your password.");
    } finally {
      setPasswordBusy(false);
    }
  };

  const renderOrders = (items: Order[]) => {
    if (orderError) return <p className="inline-error" role="alert">{orderError}</p>;
    if (ordersLoading) return <p className="muted" role="status">Loading your orders…</p>;
    if (items.length === 0) {
      return (
        <div className="profile-empty-state">
          <span className="profile-empty-icon" aria-hidden="true">⌁</span>
          <h3>No orders yet</h3>
          <p className="muted">Your next favorite is waiting in the shop.</p>
          <Link className="button button-outline" to="/">Explore the shop</Link>
        </div>
      );
    }
    return <div className="profile-order-list">{items.map((order) => <OrderCard key={order.id} order={order} />)}</div>;
  };

  return (
    <div className="page profile-dashboard">
      <div className="profile-dashboard-heading">
        <div>
          <span className="eyebrow">Your account</span>
          <h1>Account overview</h1>
        </div>
        {profile?.role === "admin" && (
          <div className="profile-actions">
            <Link className="button button-outline" to="/admin">Admin dashboard</Link>
          </div>
        )}
      </div>

      <div className="profile-dashboard-layout">
        <aside className="profile-sidebar">
          <div className="profile-sidebar-user">
            <span className="profile-avatar profile-avatar-small" aria-hidden="true">{initialsText}</span>
            <span className="profile-sidebar-identity">
              <strong>{accountName}</strong>
              <span>{accountEmail}</span>
            </span>
          </div>
          <nav className="profile-nav" aria-label="Account sections">
            {profileSections.map((section) => (
              <button
                className={activeSection === section.id ? "is-active" : ""}
                type="button"
                key={section.id}
                aria-current={activeSection === section.id ? "page" : undefined}
                onClick={() => setActiveSection(section.id)}
              >
                <span>{section.label}</span>
                {section.id === "orders" && orders.length > 0 && (
                  <span className="profile-nav-count">{orders.length}</span>
                )}
                {section.id === "wishlist" && savedProducts.length > 0 && (
                  <span className="profile-nav-count">{savedProducts.length}</span>
                )}
              </button>
            ))}
          </nav>
          {profileLoading && <span className="profile-sidebar-loading">Refreshing account…</span>}
        </aside>

        <main className="profile-main" id="profile-main">
          {activeSection === "overview" && (
            <>
              <section className="profile-overview-card">
                <div className="profile-overview-identity">
                  <span className="profile-avatar" aria-hidden="true">{initialsText}</span>
                  <div>
                    <h2>Welcome, {accountName.split(" ")[0]}.</h2>
                    <p className="muted">{accountEmail}</p>
                  </div>
                </div>
                <div className="profile-stats">
                  <div className="profile-stat">
                    <strong>{orders.length}</strong><span>Total orders</span>
                  </div>
                  <div className="profile-stat">
                    <strong>{activeOrders}</strong><span>Active orders</span>
                  </div>
                  <div className="profile-stat">
                    <strong>{savedProducts.length}</strong><span>Wishlist</span>
                  </div>
                </div>
              </section>

              <section className="profile-panel">
                <div className="profile-panel-heading">
                  <div>
                    <span className="eyebrow">Your purchases</span>
                    <h2>Recent orders</h2>
                  </div>
                  <button className="profile-text-button" type="button" onClick={() => setActiveSection("orders")}>
                    View all
                  </button>
                </div>
                {renderOrders(orders.slice(0, 3))}
              </section>

              <section className="profile-panel">
                <div className="profile-panel-heading">
                  <div>
                    <span className="eyebrow">Saved for later</span>
                    <h2>Your wishlist</h2>
                  </div>
                  <button className="profile-text-button" type="button" onClick={() => setActiveSection("wishlist")}>
                    View wishlist
                  </button>
                </div>
                {savedProducts.length > 0
                  ? <div className="product-grid">{savedProducts.slice(0, 2).map((product) => <ProductCard key={product.id} product={product} />)}</div>
                  : <p className="muted profile-inline-empty">Save products you love and they’ll show up here.</p>}
              </section>
            </>
          )}

          {activeSection === "orders" && (
            <section className="profile-panel">
              <div className="profile-panel-heading">
                <div><span className="eyebrow">Order history</span><h2>My orders</h2></div>
                <span className="muted">{orders.length} total</span>
              </div>
              {renderOrders(orders)}
            </section>
          )}

          {activeSection === "wishlist" && (
            <section className="profile-panel">
              <div className="profile-panel-heading">
                <div><span className="eyebrow">Saved for another day</span><h2>Wishlist</h2></div>
                <span className="muted">{savedProducts.length} saved</span>
              </div>
              {savedProducts.length > 0
                ? <div className="product-grid">{savedProducts.map((product) => <ProductCard key={product.id} product={product} />)}</div>
                : <div className="profile-empty-state">
                  <h3>Your wishlist is waiting</h3>
                  <p className="muted">Save products you love to find them here later.</p>
                  <Link className="button button-outline" to="/">Explore the shop</Link>
                </div>}
            </section>
          )}

          {activeSection === "addresses" && (
            <section className="profile-panel">
              <div className="profile-panel-heading">
                <div><span className="eyebrow">Delivery details</span><h2>Address & Phone</h2></div>
              </div>
              <form className="profile-settings-form" onSubmit={(event) => void saveContact(event)}>
                <label className="field">
                  Phone number
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    maxLength={40}
                    value={phoneDraft}
                    onChange={(event) => setPhoneDraft(event.target.value)}
                    placeholder="+95..."
                    required
                  />
                </label>
                <label className="field">
                  Delivery address
                  <textarea
                    autoComplete="street-address"
                    maxLength={500}
                    rows={4}
                    value={addressDraft}
                    onChange={(event) => setAddressDraft(event.target.value)}
                    placeholder="House, street, township, city"
                    required
                  />
                </label>
                {contactError && <p className="inline-error" role="alert">{contactError}</p>}
                {contactMessage && <p className="profile-success" role="status">{contactMessage}</p>}
                <button className="button" type="submit" disabled={savingContact || !phoneDraft.trim() || !addressDraft.trim()}>
                  {savingContact ? "Saving…" : "Save delivery details"}
                </button>
              </form>
            </section>
          )}

          {activeSection === "payments" && (
            <section className="profile-panel">
              <div className="profile-panel-heading">
                <div><span className="eyebrow">Checkout preferences</span><h2>Payment methods</h2></div>
              </div>
              <div className="profile-info-card">
                <span className="profile-info-icon" aria-hidden="true">◇</span>
                <div>
                  <h3>No payment details are saved</h3>
                  <p className="muted">Choose from the shop’s available payment options at checkout. Card or bank details aren’t stored in your account.</p>
                </div>
              </div>
            </section>
          )}

          {activeSection === "settings" && (
            <section className="profile-panel">
              <div className="profile-panel-heading">
                <div><span className="eyebrow">Your details</span><h2>Account settings</h2></div>
              </div>
              <form className="profile-settings-form" onSubmit={(event) => void saveName(event)}>
                <div className="profile-name-editor">
                  <div className="field">
                    <label htmlFor="profile-full-name">Full name</label>
                    <div className="profile-name-control">
                      <input
                        ref={nameInputRef}
                        id="profile-full-name"
                        autoComplete="name"
                        maxLength={120}
                        disabled={!editingName}
                        required
                        value={nameDraft}
                        onChange={(event) => setNameDraft(event.target.value)}
                      />
                      {!editingName && (
                        <button
                          className="profile-edit-name"
                          type="button"
                          aria-label="Edit name"
                          title="Edit name"
                          onClick={() => {
                            setNameMessage(null);
                            setNameError(null);
                            setEditingName(true);
                          }}
                        >
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M12 20h9" />
                            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </div>
                  {editingName && (
                    <div className="profile-form-actions">
                      <button className="button button-outline" type="submit" disabled={savingName || !nameDraft.trim()}>
                        {savingName ? "Saving…" : "Save changes"}
                      </button>
                      <button className="profile-cancel-button" type="button" disabled={savingName} onClick={() => {
                        setNameDraft(profile?.full_name ?? "");
                        setNameError(null);
                        setEditingName(false);
                      }}>Cancel</button>
                    </div>
                  )}
                  {nameError && <p className="inline-error" role="alert">{nameError}</p>}
                  {nameMessage && <p className="profile-success" role="status">{nameMessage}</p>}
                </div>
                <div className="field">
                  <div className="profile-field-heading">
                    <label htmlFor="profile-email">Sign-in email</label>
                    <span className="profile-readonly-badge">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <rect x="4" y="10" width="16" height="11" rx="2" />
                        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
                      </svg>
                      Cannot be changed
                    </span>
                  </div>
                  <div className="profile-readonly-control">
                    <input id="profile-email" type="email" autoComplete="email" readOnly value={accountEmail} />
                  </div>
                  <small>This email is used to sign in and is fixed after account creation.</small>
                </div>
              </form>

              <div className="profile-security">
                {isPasswordReset ? (
                  <form className="profile-password-form" onSubmit={(event) => void updatePassword(event)}>
                    <div>
                      <span className="eyebrow">Security</span>
                      <h3>Password</h3>
                    </div>
                    <label className="field">
                      New password
                      <input type="password" autoComplete="new-password" minLength={6} required value={password} onChange={(event) => setPassword(event.target.value)} />
                    </label>
                    <label className="field">
                      Confirm password
                      <input type="password" autoComplete="new-password" minLength={6} required value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} />
                    </label>
                    <button className="button button-outline" type="submit" disabled={passwordBusy}>
                      {passwordBusy ? "Updating…" : "Update password"}
                    </button>
                  </form>
                ) : (
                  <div className="profile-password-reset-row">
                    <div>
                      <span className="eyebrow">Security</span>
                      <h3>Password</h3>
                      <p className="muted">Click to send a password reset link.</p>
                    </div>
                    <button className="button button-outline profile-reset-button" type="button" disabled={passwordBusy} onClick={() => void requestPasswordReset()}>
                      {passwordBusy ? "Sending…" : "Send"}
                    </button>
                  </div>
                )}
                {passwordError && <p className="inline-error" role="alert">{passwordError}</p>}
                {passwordMessage && <p className="profile-success" role="status">{passwordMessage}</p>}
              </div>
              <div className="profile-signout">
                <div>
                  <h3>Sign out</h3>
                  <p className="muted">Sign out of your account on this device.</p>
                </div>
                <button className="profile-signout-button" type="button" onClick={() => void signOut()}>
                  Sign out
                </button>
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
