import { useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as ExpoImagePicker from "expo-image-picker";
import { getImageUrl } from "../lib/images";
import type { ImagePurpose } from "../lib/types";
import { uploadLocalImage } from "../lib/images";
import { palette } from "../theme";

export function ImagePicker({
  images,
  max,
  purpose,
  imageLabel,
  accent,
  onChange,
  onUploaded,
}: {
  images: string[];
  max: number;
  purpose: ImagePurpose;
  imageLabel?: string;
  accent: string;
  onChange: (images: string[]) => void;
  onUploaded: (key: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canReplace = max === 1;

  const choosePhotos = async () => {
    const remaining = canReplace ? 1 : max - images.length;
    if (remaining <= 0) {
      setError(`You can add up to ${max} image${max === 1 ? "" : "s"}.`);
      return;
    }
    setError(null);
    try {
      const permission = await ExpoImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setError("Allow photo-library access to choose an image.");
        return;
      }
      const result = await ExpoImagePicker.launchImageLibraryAsync({
        mediaTypes: ExpoImagePicker.MediaTypeOptions.Images,
        allowsMultipleSelection: max > 1,
        selectionLimit: remaining,
      });
      if (result.canceled) return;

      setBusy(true);
      const uploaded: string[] = [];
      for (const asset of result.assets) {
        const key = await uploadLocalImage(asset.uri, asset.mimeType, purpose);
        uploaded.push(key);
        onUploaded(key);
      }
      onChange(canReplace ? uploaded.slice(0, 1) : [...images, ...uploaded].slice(0, max));
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Could not upload this image.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {images.map((image, index) => {
          const uri = getImageUrl(image);
          return (
            <View key={`${image}-${index}`} style={styles.imageWrap}>
              {uri ? <Image source={{ uri }} style={styles.image} /> : <View style={styles.missing}><Text style={styles.missingText}>No preview</Text></View>}
              <Pressable style={styles.remove} onPress={() => onChange(images.filter((_, itemIndex) => itemIndex !== index))}>
                <Text style={styles.removeText}>×</Text>
              </Pressable>
              {index === 0 && (imageLabel || max > 1) && (
                <Text style={styles.mainTag}>{imageLabel ?? "Main"}</Text>
              )}
            </View>
          );
        })}
        {(images.length < max || canReplace) && (
          <Pressable style={[styles.add, { borderColor: accent }]} onPress={() => void choosePhotos()} disabled={busy}>
            {busy ? <ActivityIndicator color={accent} /> : <Text style={[styles.addText, { color: accent }]}>+ Add</Text>}
          </Pressable>
        )}
      </ScrollView>
      <Text style={styles.hint}>{max === 1 ? "One image" : `Up to ${max} images · first is the main image`}</Text>
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  row: { gap: 9 },
  imageWrap: { width: 74, height: 74, borderRadius: 12, overflow: "hidden", backgroundColor: palette.soft },
  image: { width: "100%", height: "100%" },
  missing: { flex: 1, justifyContent: "center", alignItems: "center" },
  missingText: { color: palette.muted, fontSize: 10 },
  remove: { position: "absolute", top: 3, right: 3, width: 21, height: 21, borderRadius: 11, backgroundColor: "rgba(25,25,25,0.78)", alignItems: "center", justifyContent: "center" },
  removeText: { color: "#fff", fontSize: 16, lineHeight: 18 },
  mainTag: { position: "absolute", bottom: 3, left: 3, color: palette.ink, backgroundColor: "#fff", paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, fontSize: 9 },
  add: { width: 74, height: 74, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", alignItems: "center", justifyContent: "center" },
  addText: { fontSize: 12, fontWeight: "700" },
  hint: { color: palette.muted, fontSize: 11 },
  error: { color: palette.danger, fontSize: 12 },
});
