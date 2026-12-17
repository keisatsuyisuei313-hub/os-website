import type { SupabaseClient } from "@supabase/supabase-js";

export const SHOP_IMAGE_BUCKET = "shop-images";

export async function deleteStorageImages(
  supabase: SupabaseClient,
  paths: string[],
): Promise<void> {
  const uniquePaths = [...new Set(paths.filter(Boolean))];
  if (uniquePaths.length === 0) return;
  const { error } = await supabase.storage
    .from(SHOP_IMAGE_BUCKET)
    .remove(uniquePaths);
  if (error) throw new Error(`Storage cleanup failed: ${error.message}`);
}
