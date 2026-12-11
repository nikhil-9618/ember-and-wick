import { assertSameOrigin, apiRoute, json } from "@/lib/http";
import {
  clearedAdminSessionCookie,
  clearedSessionCookie,
  getSignedInSessions,
  revokeSession,
} from "@/lib/auth";

/** Ends every session this browser holds, on the storefront and in the panel. */
export const POST = apiRoute(async (request) => {
  assertSameOrigin(request);
  const sessions = await getSignedInSessions();
  for (const session of sessions) await revokeSession(session.sessionId);

  const response = json({ ok: true });
  response.headers.append("Set-Cookie", clearedSessionCookie());
  response.headers.append("Set-Cookie", clearedAdminSessionCookie());
  return response;
});
