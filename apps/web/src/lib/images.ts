import {
  deleteStorageImages as deleteStorageImagesShared,
  getPublicImageUrl,
  getStorageObjectPaths,
  MAX_IMAGE_DIMENSION,
  SHOP_IMAGE_BUCKET,
  WEBP_IMAGE_QUALITY,
} from "@small-shop/shared";
import { getSupabase, getSupabaseUrl } from "./supabase";

export type ImagePurpose = "product-image" | "store-logo";
export { MAX_IMAGE_BYTES } from "@small-shop/shared";
import { MAX_IMAGE_BYTES } from "@small-shop/shared";
const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);

export async function uploadImage(file: File, purpose: ImagePurpose): Promise<string> {
  if (!allowedTypes.has(file.type)) {
    throw new Error("Choose a JPEG, PNG, WebP, or AVIF image.");
  }

  const image = await convertToWebP(file);
  if (image.size > MAX_IMAGE_BYTES) {
    throw new Error("Images must be 8 MB or smaller after compression.");
  }
  const supabase = getSupabase();
  const folder = purpose === "store-logo" ? "store/logos" : "products";
  const path = `${folder}/${crypto.randomUUID()}.webp`;
  const { data, error } = await supabase.storage.from(SHOP_IMAGE_BUCKET).upload(path, image, {
    cacheControl: "31536000",
    contentType: "image/webp",
    upsert: false,
  });
  if (error) throw new Error(`Image upload failed: ${error.message}`);
  return data.path;
}

async function convertToWebP(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  try {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not process the selected image.");
    context.drawImage(bitmap, 0, 0, width, height);
    const image = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => {
        if (result) resolve(result);
        else reject(new Error("Could not compress the selected image."));
      }, "image/webp", WEBP_IMAGE_QUALITY);
    });
    if (image.type !== "image/webp") {
      throw new Error("This browser cannot encode WebP images.");
    }
    return image;
  } finally {
    bitmap.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function deleteStorageImages(paths: string[]): Promise<void> {
  await deleteStorageImagesShared(getSupabase(), paths);
}

export function getImageUrl(value: string | null | undefined): string | null {
  return getPublicImageUrl(value, getSupabaseUrl());
}

export function storageObjectPaths(values: Array<string | null | undefined>): string[] {
  return getStorageObjectPaths(values, getSupabaseUrl());
}

export function productImage(product: {
  main_image?: string | null;
  variants: Array<{ images: string[] }>;
}): string | null {
  const key = product.main_image || product.variants.flatMap((variant) => variant.images)[0];
  return getImageUrl(key);
}
