import { getDb } from "@/lib/db";
import { apiRoute, json } from "@/lib/http";

export const GET = apiRoute(async () => {
  const started = Date.now();
  let database = "ok";
  try {
    const db = await getDb();
    await db.users.findOne({});
  } catch {
    database = "unavailable";
  }
  const healthy = database === "ok";
  // The public health check must not reveal which payment provider is active or
  // whether the test switch is on (EW-02): an operator reads that at
  // /admin/settings, and only the database readiness is public.
  return json(
    {
      status: healthy ? "ok" : "degraded",
      database,
      latencyMs: Date.now() - started,
      time: new Date().toISOString(),
    },
    { status: healthy ? 200 : 503 },
  );
});