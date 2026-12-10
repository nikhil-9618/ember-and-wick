import { getDb } from "@/lib/db";
import { apiRoute, json } from "@/lib/http";
import { requireAdminCapability } from "@/lib/auth";
import { getPaymentConfig } from "@/lib/config";

/**
 * The operator view of the same check the public probe makes. It is behind the
 * `settings` capability (Super Admin only), so the extra detail — database
 * latency, deployment time, index state and which integrations are configured —
 * never reaches an anonymous caller.
 *
 * Configuration is reported as a yes/no presence flag. No value, connection
 * string, host name or key is echoed here.
 */
export const GET = apiRoute(async (request) => {
  await requireAdminCapability(request, "settings");

  const started = Date.now();
  let database: "ok" | "unavailable" = "ok";
  let latencyMs: number | null = null;
  try {
    const db = await getDb();
    await db.users.findOne({});
    latencyMs = Date.now() - started;
  } catch {
    database = "unavailable";
  }

  const payments = await getPaymentConfig();
  return json(
    {
      status: database === "ok" ? "ok" : "degraded",
      database,
      latencyMs,
      time: new Date().toISOString(),
      integrations: {
        payments: payments.mode,
        razorpayWebhook: payments.webhookSecret ? "configured" : "missing",
        mongoUri: process.env.MONGODB_URI ? "configured" : "missing",
        resend: process.env.RESEND_API_KEY ? "configured" : "missing",
        otpFromEmail: process.env.OTP_FROM_EMAIL ? "configured" : "missing",
      },
    },
    { status: database === "ok" ? 200 : 503 },
  );
});
