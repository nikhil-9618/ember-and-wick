import { getDb } from "@/lib/db";
import { apiRoute, json } from "@/lib/http";

/**
 * The public liveness probe. It answers one question — is the app up and can it
 * reach the database — and says nothing else. Latency, timestamps, index state
 * and the payment/email configuration are operational detail: an unauthenticated
 * caller learns nothing from them except how to time an attack or fingerprint
 * the deployment. Operators read the full picture at `/api/v1/admin/diagnostics`
 * and `/admin/settings`.
 */
export const GET = apiRoute(async () => {
  let healthy = false;
  try {
    const db = await getDb();
    await db.users.findOne({});
    healthy = true;
  } catch {
    healthy = false;
  }
  return json({ status: healthy ? "ok" : "unavailable" }, { status: healthy ? 200 : 503 });
});
