import { apiRoute, json } from "@/lib/http";
import { requireAdminCapability } from "@/lib/auth";
import { listAdminAuditEntries } from "@/lib/services/audit";
import { parseDateBound, parsePageNumber } from "@/lib/pagination";

export const GET = apiRoute(async (request) => {
  await requireAdminCapability(request, "audit_log");
  const params = new URL(request.url).searchParams;
  const result = await listAdminAuditEntries({
    q: params.get("q") ?? undefined,
    entityType: params.get("entityType") ?? undefined,
    entityId: params.get("entityId") ?? undefined,
    action: params.get("action") ?? undefined,
    from: parseDateBound(params.get("from") ?? undefined, "start"),
    to: parseDateBound(params.get("to") ?? undefined, "end"),
    page: parsePageNumber(params.get("page") ?? undefined),
    perPage: Math.min(100, Math.max(1, Number(params.get("perPage") ?? 25))),
  });
  return json({
    entries: result.items,
    pagination: { page: result.page, perPage: result.perPage, total: result.total, pages: result.pages },
  });
});
