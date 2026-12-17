import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabase, isSupabaseConfigured } from "./supabase";
import type { Product, Profile, StoreSettings, ProductVariant } from "./types";

type StoreContextValue = {
  session: Session | null;
  profile: Profile | null;
  profileLoading: boolean;
  settings: StoreSettings | null;
  products: Product[];
  loading: boolean;
  error: string | null;
  search: string;
  setSearch: (value: string) => void;
  toggleSavedProduct: (productId: string) => Promise<void>;
  refreshCatalog: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, returnTo?: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  updateProfileName: (fullName: string) => Promise<void>;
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
      : "Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in apps/web/.env.",
  );
  const [search, setSearch] = useState("");

  const refreshCatalog = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setLoading(true);
    try {
      const supabase = getSupabase();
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
      const { data, error: profileError } = await getSupabase()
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
    const supabase = getSupabase();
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

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, [loadProfile, refreshCatalog]);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    const { error: signInError } = await getSupabase().auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (signInError) throw signInError;
  }, []);

  const signUpWithEmail = useCallback(async (
    email: string,
    password: string,
    returnTo?: string,
  ): Promise<boolean> => {
    const redirectTo = new URL("/profile", window.location.origin);
    if (returnTo?.startsWith("/") && !returnTo.startsWith("//")) {
      redirectTo.searchParams.set("next", returnTo);
    }
    const { data, error: signUpError } = await getSupabase().auth.signUp({
      email: email.trim(),
      password,
      options: { emailRedirectTo: redirectTo.toString() },
    });
    if (signUpError) throw signUpError;
    return !data.session;
  }, []);

  const signOut = useCallback(async () => {
    const { error: signOutError } = await getSupabase().auth.signOut();
    if (signOutError) throw signOutError;
  }, []);

  const updateProfileName = useCallback(async (fullName: string) => {
    if (!profile) throw new Error("Your profile is still loading.");
    const normalizedName = fullName.trim();
    if (!normalizedName) throw new Error("Enter your name before saving.");
    const { error: updateError } = await getSupabase()
      .from("profiles")
      .update({ full_name: normalizedName })
      .eq("id", profile.id);
    if (updateError) throw updateError;
    setProfile({ ...profile, full_name: normalizedName });
  }, [profile]);

  const updateProfileContact = useCallback(async (phoneNumber: string, deliveryAddress: string) => {
    if (!profile) throw new Error("Your profile is still loading.");
    const normalizedPhone = phoneNumber.trim();
    const normalizedAddress = deliveryAddress.trim();
    if (!normalizedPhone) throw new Error("Enter a phone number.");
    if (!normalizedAddress) throw new Error("Enter a delivery address.");
    const { error: updateError } = await getSupabase()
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

  const toggleSavedProduct = useCallback(async (productId: string) => {
    if (!profile) throw new Error("Sign in to save products for later.");
    const saved = profile.saved_product_ids.includes(productId);
    const savedProductIds = saved
      ? profile.saved_product_ids.filter((id) => id !== productId)
      : [...profile.saved_product_ids, productId];
    const { error: saveError } = await getSupabase()
      .from("profiles")
      .update({ saved_product_ids: savedProductIds })
      .eq("id", profile.id);
    if (saveError) throw saveError;
    setProfile({ ...profile, saved_product_ids: savedProductIds });
  }, [profile]);

  const value = useMemo(() => ({
    session,
    profile,
    profileLoading,
    settings,
    products,
    loading,
    error,
    search,
    setSearch,
    toggleSavedProduct,
    refreshCatalog,
    signInWithEmail,
    signUpWithEmail,
    signOut,
    updateProfileName,
    updateProfileContact,
  }), [
    session, profile, profileLoading, settings, products, loading, error, search,
    toggleSavedProduct, refreshCatalog, signInWithEmail, signUpWithEmail, signOut,
    updateProfileName, updateProfileContact,
  ]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreContextValue {
  const context = useContext(StoreContext);
  if (!context) throw new Error("useStore must be used inside StoreProvider.");
  return context;
}
