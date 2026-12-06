import { apiRoute, json } from "@/lib/http";
import { releaseExpiredOrders } from "@/lib/services/checkout";

/**
 * Releases stock held by orders that never paid (EW-09).
 *
 * It runs from the Vercel cron (Authorization: Bearer CRON_SECRET) and lazily
 * from checkout, so an abandoned order cannot hold stock until someone
 * notices. Without CRON_SECRET the route does not exist.
 */
function authorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 8) return false;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}

const run = apiRoute(async (request) => {
  if (!authorised(request)) {
    return json({ error: { code: "forbidden", message: "Not found." } }, { status: 401 });
  }
  const released = await releaseExpiredOrders(200);
  return json({ ok: true, released });
});

export const GET = run;
export const POST = run;
