import { apiRoute } from "@/lib/http";
import { notFound } from "@/lib/errors";
import { getMediaBinary } from "@/lib/services/cms";

/** Public, read-only delivery of an image uploaded to the media library. */
export const GET = apiRoute(async (_request, context: { params: Promise<{ id: string }> }) => {
  const { id } = await context.params;
  const asset = await getMediaBinary(id);
  if (!asset) throw notFound("Image not found.");
  return new Response(new Uint8Array(asset.data), {
    status: 200,
    headers: {
      "Content-Type": asset.mimeType,
      "Content-Length": String(asset.data.length),
      "Cache-Control": "public, max-age=31536000, immutable",
      "Content-Disposition": `inline; filename="${asset.name.replace(/["\\\r\n]/g, "_")}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
});
