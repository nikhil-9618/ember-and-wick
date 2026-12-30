"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const MAX_BYTES = 2 * 1024 * 1024;

/** Uploads an image straight to the media library (max 2 MB). */
export function MediaUploader() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function upload(formData: FormData) {
    const file = formData.get("file");
    if (file instanceof File && file.size > MAX_BYTES) {
      setError("The file is larger than 2 MB. Compress it or use a smaller image.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/v1/admin/media", { method: "POST", body: formData });
      const payload = (await response.json().catch(() => null)) as
        | { asset?: { url?: string }; error?: { message?: string } }
        | null;
      if (!response.ok) {
        setError(payload?.error?.message ?? "The upload failed. Try again.");
        return;
      }
      setNotice(`Uploaded. Link: ${payload?.asset?.url ?? ""}`);
      router.refresh();
    } catch {
      setError("The upload failed. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      action={upload}
      className="mt-6 grid gap-3 border border-line p-4 sm:grid-cols-6"
    >
      <h2 className="text-lg sm:col-span-6">Upload an image</h2>
      <label className="block sm:col-span-2">
        <span className="eyebrow">Image (JPEG, PNG, WebP, GIF, max 2 MB)</span>
        <input name="file" type="file" accept="image/jpeg,image/png,image/webp,image/gif" required className="mt-1 w-full text-sm" />
      </label>
      <label className="block sm:col-span-2">
        <span className="eyebrow">Name</span>
        <input name="name" maxLength={120} placeholder="Spring banner" className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
      </label>
      <label className="block sm:col-span-2">
        <span className="eyebrow">Alt text (describes the image)</span>
        <input name="alt" maxLength={200} className="mt-1 w-full border border-line bg-ivory px-2 py-1.5 text-sm" />
      </label>
      <div className="sm:col-span-6">
        <button type="submit" disabled={busy} className="bg-ink px-4 py-2 text-sm text-ivory hover:bg-clay-dark disabled:opacity-60">
          {busy ? "Uploading…" : "Upload image"}
        </button>
      </div>
      {error ? <p role="alert" className="text-sm text-clay-dark sm:col-span-6">{error}</p> : null}
      {notice ? <p className="text-sm text-sage sm:col-span-6">{notice}</p> : null}
    </form>
  );
}
