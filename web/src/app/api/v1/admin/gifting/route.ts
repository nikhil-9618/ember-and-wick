import { apiRoute, json } from "@/lib/http";
import { requireAdminCapability } from "@/lib/auth";
import { listAdminGiftOrders } from "@/lib/services/admin-lists";
import { parseDateBound, parsePageNumber } from "@/lib/pagination";

export const GET = apiRoute(async (request) => {
  await requireAdminCapability(request, "cms");
  const params = new URL(request.url).searchParams;
  const result = await listAdminGiftOrders({
    from: parseDateBound(params.get("from") ?? undefined, "start"),
    to: parseDateBound(params.get("to") ?? undefined, "end"),
    page: parsePageNumber(params.get("page") ?? undefined),
    perPage: Math.min(100, Math.max(1, Number(params.get("perPage") ?? 25))),
  });
  return json({
    orders: result.items,
    stats: result.stats,
    pagination: { page: result.page, perPage: result.perPage, total: result.total, pages: result.pages },
  });
});
