import { apiRoute, json } from "@/lib/http";
import { requireAdminCapability } from "@/lib/auth";
import { getSupportCounts, listAdminSupportMessages } from "@/lib/services/admin-catalog-lists";
import { parseDateBound, parsePageNumber } from "@/lib/pagination";

export const GET = apiRoute(async (request) => {
  await requireAdminCapability(request, "support");
  const params = new URL(request.url).searchParams;
  const [result, counts] = await Promise.all([
    listAdminSupportMessages({
      status: params.get("status") ?? undefined,
      q: params.get("q") ?? undefined,
      from: parseDateBound(params.get("from") ?? undefined, "start"),
      to: parseDateBound(params.get("to") ?? undefined, "end"),
      page: parsePageNumber(params.get("page") ?? undefined),
      perPage: Math.min(100, Math.max(1, Number(params.get("perPage") ?? 25))),
    }),
    getSupportCounts(),
  ]);
  return json({
    messages: result.items,
    counts,
    pagination: { page: result.page, perPage: result.perPage, total: result.total, pages: result.pages },
  });
});
