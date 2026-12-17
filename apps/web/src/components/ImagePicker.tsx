import { useState } from "react";
import { getImageUrl, type ImagePurpose, uploadImage } from "../lib/images";

export function ImagePicker({
  images,
  max,
  purpose,
  imageLabel,
  onChange,
  onUploaded,
}: {
  images: string[];
  max: number;
  purpose: ImagePurpose;
  imageLabel?: string;
  onChange: (images: string[]) => void;
  onUploaded: (key: string) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canReplace = max === 1;

  const uploadFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const remaining = canReplace ? 1 : max - images.length;
    const selected = [...files].slice(0, remaining);
    if (selected.length < files.length) {
      setError(`You can add up to ${max} image${max === 1 ? "" : "s"}.`);
    } else {
      setError(null);
    }
    if (!selected.length) return;

    setUploading(true);
    try {
      const uploaded: string[] = [];
      for (const file of selected) {
        const key = await uploadImage(file, purpose);
        uploaded.push(key);
        onUploaded(key);
      }
      onChange(canReplace ? [uploaded[0]] : [...images, ...uploaded]);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Could not upload this image.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="image-picker">
      <div className="image-picker-grid">
        {images.map((image, index) => {
          const url = getImageUrl(image);
          return (
            <div className="image-picker-item" key={`${image}-${index}`}>
              {url ? <img src={url} alt={`Uploaded image ${index + 1}`} /> : <span>Image URL unavailable</span>}
              <button type="button" onClick={() => onChange(images.filter((_, itemIndex) => itemIndex !== index))} aria-label={`Remove image ${index + 1}`}>×</button>
              {index === 0 && (imageLabel || max > 1) && <small>{imageLabel ?? "Main"}</small>}
            </div>
          );
        })}
        {(images.length < max || canReplace) && (
          <label className="image-upload-tile">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif"
              multiple={max > 1}
              disabled={uploading}
              onChange={(event) => {
                void uploadFiles(event.target.files);
                event.currentTarget.value = "";
              }}
            />
            <span aria-hidden="true">{uploading ? "…" : "+"}</span>
            <small>{uploading ? "Uploading" : canReplace && images.length ? "Replace" : "Add photo"}</small>
          </label>
        )}
      </div>
      <small className="muted">{max === 1 ? "One image." : `Up to ${max} images; first is the main photo.`}</small>
      {error && <span className="inline-error">{error}</span>}
    </div>
  );
}
