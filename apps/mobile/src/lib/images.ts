import {
  deleteStorageImages as deleteStorageImagesShared,
  getPublicImageUrl,
  getStorageObjectPaths,
  MAX_IMAGE_DIMENSION,
  MAX_IMAGE_BYTES,
  SHOP_IMAGE_BUCKET,
  WEBP_IMAGE_QUALITY,
} from "@small-shop/shared";
import type { ImagePurpose } from "./types";
import { getMobileSupabase, mobileConfig } from "./supabase";
import * as Crypto from "expo-crypto";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

export function getImageUrl(value: string | null | undefined): string | null {
  return getPublicImageUrl(value, mobileConfig.supabaseUrl);
}

export function storageObjectPaths(values: Array<string | null | undefined>): string[] {
  return getStorageObjectPaths(values, mobileConfig.supabaseUrl);
}

export async function uploadLocalImage(
  uri: string,
  contentType: string | null | undefined,
  purpose: ImagePurpose,
): Promise<string> {
  const supportedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
  const mimeType = contentType || "image/jpeg";
  if (!supportedTypes.has(mimeType)) {
    throw new Error("Choose a JPEG, PNG, WebP, or AVIF image.");
  }

  const context = ImageManipulator.manipulate(uri, {
    maxWidth: MAX_IMAGE_DIMENSION,
    maxHeight: MAX_IMAGE_DIMENSION,
  });
  let imageRef: Awaited<ReturnType<typeof context.renderAsync>> | undefined;
  let image: Blob;
  try {
    imageRef = await context.renderAsync();
    const result = await imageRef.saveAsync({
      compress: WEBP_IMAGE_QUALITY,
      format: SaveFormat.WEBP,
    });
    const fileResponse = await fetch(result.uri);
    if (!fileResponse.ok) throw new Error("Could not read the processed image.");
    image = await fileResponse.blob();
  } finally {
    imageRef?.release();
    context.release();
  }
  if (image.size === 0) throw new Error("The selected image is empty.");
  if (image.size > MAX_IMAGE_BYTES) {
    throw new Error("Images must be 8 MB or smaller after compression.");
  }

  const supabase = getMobileSupabase();
  const body = await image.arrayBuffer();
  const folder = purpose === "store-logo" ? "store/logos" : "products";
  const path = `${folder}/${Crypto.randomUUID()}.webp`;
  const { data, error } = await supabase.storage.from(SHOP_IMAGE_BUCKET).upload(path, body, {
    cacheControl: "31536000",
    contentType: "image/webp",
    upsert: false,
  });
  if (error) throw new Error(`Image upload failed: ${error.message}`);
  return data.path;
}

export async function deleteStorageImages(paths: string[]): Promise<void> {
  await deleteStorageImagesShared(getMobileSupabase(), paths);
}
