import { apiRoute, json } from "@/lib/http";
import { requireAdminCapability } from "@/lib/auth";
import { listAdminCustomers } from "@/lib/services/admin-lists";
import { parseDateBound, parsePageNumber } from "@/lib/pagination";

export const GET = apiRoute(async (request) => {
  await requireAdminCapability(request, "customers");
  const url = new URL(request.url);
  const q = url.searchParams.get("q") ?? undefined;
  const from = parseDateBound(url.searchParams.get("from") ?? undefined, "start");
  const to = parseDateBound(url.searchParams.get("to") ?? undefined, "end");
  const page = parsePageNumber(url.searchParams.get("page") ?? undefined);
  const perPage = Math.min(100, Math.max(1, Number(url.searchParams.get("perPage") ?? 25)));
  const result = await listAdminCustomers({ q, from, to, page, perPage });
  return json({
    customers: result.items,
    pagination: { page: result.page, perPage: result.perPage, total: result.total, pages: result.pages },
  });
});
