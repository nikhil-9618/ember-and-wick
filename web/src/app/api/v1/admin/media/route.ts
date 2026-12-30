import { z } from "zod";
import { assertSameOrigin, apiRoute, json, readJson } from "@/lib/http";
import { badRequest, notFound } from "@/lib/errors";
import { requireAdminCapability } from "@/lib/auth";
import { auditActor, recordAudit } from "@/lib/services/audit";
import {
  createMediaImage,
  createMediaLink,
  deleteMediaAsset,
  listMedia,
  getMediaBinary,
  type MediaAsset,
} from "@/lib/services/cms";
import { mediaLinkSchema } from "@/lib/validation";

export const MAX_MEDIA_BYTES = 2 * 1024 * 1024;
const MAX_FORM_BYTES = MAX_MEDIA_BYTES + 64 * 1024;

/** Detect the real image type from the first bytes, never from the file name. */
function sniffImage(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return "image/png";
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) return "image/gif";
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

/** GET: list media assets (images and video links). */
export const GET = apiRoute(async (request) => {
  await requireAdminCapability(request, "cms");
  const assets = await listMedia(200);
  return json({ assets });
});

/**
 * POST: upload an image (multipart form) or add a video link (JSON).
 * Images are capped at 2 MB and must be JPEG, PNG, WebP or GIF by content.
 */
export const POST = apiRoute(async (request) => {
  assertSameOrigin(request);
  const auth = await requireAdminCapability(request, "cms");
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();

  if (contentType.includes("application/json")) {
    const input = await readJson(request, mediaLinkSchema);
    const asset = await createMediaLink({
      name: input.name,
      url: input.url,
      kind: input.kind,
      alt: input.alt || null,
      createdBy: auth.user.id,
    });
    await recordAudit({
      actor: auditActor(auth),
      action: "media.created",
      entityType: "media",
      entityId: asset.id,
      summary: `Added video link "${asset.name}"`,
    });
    return json({ ok: true, asset }, { status: 201 });
  }

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_FORM_BYTES) throw badRequest("The file is larger than 2 MB.");

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw badRequest("Send the image as a file upload.");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw badRequest("Choose an image file to upload.");
  if (file.size === 0) throw badRequest("The file is empty.");
  if (file.size > MAX_MEDIA_BYTES) throw badRequest("The file is larger than 2 MB.");

  const data = Buffer.from(await file.arrayBuffer());
  if (data.length > MAX_MEDIA_BYTES) throw badRequest("The file is larger than 2 MB.");
  const mimeType = sniffImage(data);
  if (!mimeType) throw badRequest("Only JPEG, PNG, WebP and GIF images can be uploaded.");

  const rawName = typeof form.get("name") === "string" ? (form.get("name") as string).trim() : "";
  const alt = typeof form.get("alt") === "string" ? (form.get("alt") as string).trim() : "";
  const name = rawName || file.name || "image";
  if (name.length > 120) throw badRequest("Keep the name under 120 characters.");

  const asset: MediaAsset = await createMediaImage({
    name,
    mimeType,
    data,
    alt: alt || null,
    createdBy: auth.user.id,
  });
  await recordAudit({
    actor: auditActor(auth),
    action: "media.created",
    entityType: "media",
    entityId: asset.id,
    summary: `Uploaded image "${asset.name}" (${data.length} bytes)`,
  });
  return json({ ok: true, asset }, { status: 201 });
});

const deleteSchema = z.object({ id: z.string().trim().min(3).max(80) });

/** DELETE: remove one asset from the library. */
export const DELETE = apiRoute(async (request) => {
  assertSameOrigin(request);
  const auth = await requireAdminCapability(request, "cms");
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const parsed = deleteSchema.safeParse({ id });
  if (!parsed.success) throw badRequest("Choose an item to delete.");
  const existing = await getMediaBinary(parsed.data.id);
  const list = await listMedia(500);
  const found = existing ?? (list.some((item) => item.id === parsed.data.id) ? { name: "" } : null);
  if (!found) throw notFound("That item no longer exists.");

  await deleteMediaAsset(parsed.data.id);
  await recordAudit({
    actor: auditActor(auth),
    action: "media.deleted",
    entityType: "media",
    entityId: parsed.data.id,
    summary: `Deleted media item ${parsed.data.id}`,
  });
  return json({ ok: true });
});
