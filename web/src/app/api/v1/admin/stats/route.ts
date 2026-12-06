import { apiRoute, json } from "@/lib/http";
import { requireAdminCapability } from "@/lib/auth";
import { getDashboard } from "@/lib/services/analytics";

export const GET = apiRoute(async (request) => {
  await requireAdminCapability(request, "dashboard");
  return json(await getDashboard());
});
