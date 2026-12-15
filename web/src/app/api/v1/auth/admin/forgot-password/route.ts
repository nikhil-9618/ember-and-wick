import { assertSameOrigin, apiRoute, clientIp, json, readJson } from "@/lib/http";
import { forgotPasswordSchema } from "@/lib/validation";
import { startAdminPasswordReset } from "@/lib/services/totp";

/**
 * Starts staff password recovery. No email is sent: the account proves itself
 * with the authenticator app at the next step. The reply is the same for every
 * address, so it does not reveal which emails are staff accounts.
 */
export const POST = apiRoute(async (request) => {
  assertSameOrigin(request);
  const input = await readJson(request, forgotPasswordSchema);
  const started = await startAdminPasswordReset({
    email: input.email,
    ip: clientIp(request),
  });
  return json(started, { status: 202 });
});
