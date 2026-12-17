import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { AppState } from "react-native";
import type { Session } from "@supabase/supabase-js";
import type { Product, ProductVariant, Profile, StoreSettings } from "@small-shop/shared";
import { getMobileSupabase, isSupabaseConfigured } from "../lib/supabase";

type StoreContextValue = {
  session: Session | null;
  profile: Profile | null;
  profileLoading: boolean;
  settings: StoreSettings | null;
  products: Product[];
  loading: boolean;
  error: string | null;
  authError: string | null;
  search: string;
  setSearch: (value: string) => void;
  refreshCatalog: () => Promise<void>;
  toggleSavedProduct: (productId: string) => Promise<void>;
  setAuthError: (message: string | null) => void;
  signOut: () => Promise<void>;
  updateProfileContact: (phoneNumber: string, deliveryAddress: string) => Promise<void>;
};

const StoreContext = createContext<StoreContextValue | null>(null);

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) return error.message;
  return "Unexpected error while loading the shop.";
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoading, setProfileLoading] = useState(isSupabaseConfigured);
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [error, setError] = useState<string | null>(
    isSupabaseConfigured
      ? null
      : "Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in apps/mobile/.env.",
  );
  const [search, setSearch] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);

  const refreshCatalog = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setLoading(true);
    try {
      const supabase = getMobileSupabase();
      const [settingsResult, productsResult, variantsResult] = await Promise.all([
        supabase.from("store_settings").select("*").limit(1).maybeSingle(),
        supabase.from("products").select("*").eq("is_active", true)
          .order("created_at", { ascending: false }),
        supabase.from("product_variants").select("*"),
      ]);
      if (settingsResult.error) throw settingsResult.error;
      if (productsResult.error) throw productsResult.error;
      if (variantsResult.error) throw variantsResult.error;
      const variants = variantsResult.data as ProductVariant[];
      setSettings(settingsResult.data as StoreSettings | null);
      setProducts((productsResult.data ?? []).map((product) => ({
        ...product,
        variants: variants.filter((variant) => variant.product_id === product.id),
      })) as Product[]);
      setError(null);
    } catch (loadError) {
      setError(messageOf(loadError));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadProfile = useCallback(async (userId: string | null) => {
    if (!userId || !isSupabaseConfigured) {
      setProfile(null);
      setProfileLoading(false);
      return;
    }
    setProfileLoading(true);
    try {
      const { data, error: profileError } = await getMobileSupabase()
        .from("profiles")
        .select("id,email,full_name,phone_number,delivery_address,role,saved_product_ids")
        .eq("id", userId)
        .maybeSingle();
      if (profileError) throw profileError;
      setProfile(data as Profile | null);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const supabase = getMobileSupabase();
    let active = true;
    const initialize = async () => {
      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!active) return;
      setSession(data.session);
      await Promise.all([
        refreshCatalog(),
        loadProfile(data.session?.user.id ?? null),
      ]);
    };
    void initialize().catch((loadError: unknown) => {
      if (active) setError(messageOf(loadError));
    });

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        setSession(nextSession);
        void loadProfile(nextSession?.user.id ?? null).catch((loadError: unknown) => {
          if (active) setError(messageOf(loadError));
        });
      },
    );
    const appStateListener = AppState.addEventListener("change", (state) => {
      if (state === "active") void supabase.auth.startAutoRefresh();
      else void supabase.auth.stopAutoRefresh();
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
      appStateListener.remove();
    };
  }, [loadProfile, refreshCatalog]);

  const toggleSavedProduct = useCallback(async (productId: string) => {
    if (!profile) throw new Error("Sign in to save products for later.");
    const savedProductIds = profile.saved_product_ids.includes(productId)
      ? profile.saved_product_ids.filter((id) => id !== productId)
      : [...profile.saved_product_ids, productId];
    const { error: saveError } = await getMobileSupabase()
      .from("profiles")
      .update({ saved_product_ids: savedProductIds })
      .eq("id", profile.id);
    if (saveError) throw saveError;
    setProfile({ ...profile, saved_product_ids: savedProductIds });
  }, [profile]);

  const signOut = useCallback(async () => {
    const { error: signOutError } = await getMobileSupabase().auth.signOut();
    if (signOutError) throw signOutError;
  }, []);
  const updateProfileContact = useCallback(async (phoneNumber: string, deliveryAddress: string) => {
    if (!profile) throw new Error("Your profile is still loading.");
    const normalizedPhone = phoneNumber.trim();
    const normalizedAddress = deliveryAddress.trim();
    if (!normalizedPhone) throw new Error("Enter a phone number.");
    if (!normalizedAddress) throw new Error("Enter a delivery address.");
    const { error: updateError } = await getMobileSupabase()
      .from("profiles")
      .update({
        phone_number: normalizedPhone,
        delivery_address: normalizedAddress,
      })
      .eq("id", profile.id);
    if (updateError) throw updateError;
    setProfile({
      ...profile,
      phone_number: normalizedPhone,
      delivery_address: normalizedAddress,
    });
  }, [profile]);
  const value = useMemo(() => ({
    session,
    profile,
    profileLoading,
    settings,
    products,
    loading,
    error,
    authError,
    search,
    setSearch,
    refreshCatalog,
    toggleSavedProduct,
    setAuthError,
    signOut,
    updateProfileContact,
  }), [
    session, profile, profileLoading, settings, products, loading, error, authError,
    search, refreshCatalog, toggleSavedProduct, signOut, updateProfileContact,
  ]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreContextValue {
  const context = useContext(StoreContext);
  if (!context) throw new Error("useStore must be used inside StoreProvider.");
  return context;
}
