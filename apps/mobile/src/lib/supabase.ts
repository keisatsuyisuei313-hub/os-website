import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { createShopSupabase } from "@small-shop/shared";
import type { SupabaseClient } from "@supabase/supabase-js";

type ExpoExtra = {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  storeUrl?: string;
};

const extra = Constants.expoConfig?.extra as ExpoExtra | undefined;
export const mobileConfig = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? extra?.supabaseUrl ?? "",
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? extra?.supabaseAnonKey ?? "",
  storeUrl: process.env.EXPO_PUBLIC_STORE_URL ?? extra?.storeUrl,
};

export const isSupabaseConfigured = Boolean(
  mobileConfig.supabaseUrl && mobileConfig.supabaseAnonKey,
);

let client: SupabaseClient | null = null;

export function getMobileSupabase(): SupabaseClient {
  if (!isSupabaseConfigured) {
    throw new Error("Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in apps/mobile/.env.");
  }
  client ??= createShopSupabase(mobileConfig.supabaseUrl, mobileConfig.supabaseAnonKey, {
    auth: {
      storage: AsyncStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
  return client;
}
