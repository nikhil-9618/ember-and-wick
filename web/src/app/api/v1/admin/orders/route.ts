import { apiRoute, json } from "@/lib/http";
import { requireAdminCapability } from "@/lib/auth";
import { listAdminOrders } from "@/lib/services/orders";
import { parseDateBound, parsePageNumber } from "@/lib/pagination";

export const GET = apiRoute(async (request) => {
  await requireAdminCapability(request, "orders");
  const url = new URL(request.url);
  const status = url.searchParams.get("status") ?? undefined;
  const q = url.searchParams.get("q") ?? undefined;
  const from = parseDateBound(url.searchParams.get("from") ?? undefined, "start");
  const to = parseDateBound(url.searchParams.get("to") ?? undefined, "end");
  const page = parsePageNumber(url.searchParams.get("page") ?? undefined);
  const perPage = Math.min(100, Math.max(1, Number(url.searchParams.get("perPage") ?? 25)));
  const result = await listAdminOrders({ status, q, from, to, page, perPage });
  return json({
    orders: result.items,
    pagination: { page: result.page, perPage: result.perPage, total: result.total, pages: result.pages },
  });
});
