import { apiRoute, json } from "@/lib/http";
import { requireAdminCapability } from "@/lib/auth";
import { getPaymentStats, listAdminPayments } from "@/lib/services/admin-catalog-lists";
import { parseDateBound, parsePageNumber } from "@/lib/pagination";

export const GET = apiRoute(async (request) => {
  await requireAdminCapability(request, "payments");
  const params = new URL(request.url).searchParams;
  const [result, stats] = await Promise.all([
    listAdminPayments({
      status: params.get("status") ?? undefined,
      from: parseDateBound(params.get("from") ?? undefined, "start"),
      to: parseDateBound(params.get("to") ?? undefined, "end"),
      page: parsePageNumber(params.get("page") ?? undefined),
      perPage: Math.min(100, Math.max(1, Number(params.get("perPage") ?? 25))),
    }),
    getPaymentStats(),
  ]);
  return json({
    payments: result.items,
    stats,
    pagination: { page: result.page, perPage: result.perPage, total: result.total, pages: result.pages },
  });
});
