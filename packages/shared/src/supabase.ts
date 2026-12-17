import {
  createClient,
  type SupabaseClient,
  type SupabaseClientOptions,
} from "@supabase/supabase-js";

export function createShopSupabase(
  url: string,
  anonKey: string,
  options: SupabaseClientOptions<"public"> = {},
): SupabaseClient {
  if (!url || !anonKey) {
    throw new Error("Supabase URL and anon key are required.");
  }
  return createClient(url, anonKey, {
    ...options,
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
      ...options.auth,
    },
  });
}
