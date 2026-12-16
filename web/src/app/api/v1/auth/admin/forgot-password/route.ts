import { assertSameOrigin, apiRoute, clientIp, json, readJson } from "@/lib/http";
import { forgotPasswordSchema } from "@/lib/validation";
import { startPasswordReset } from "@/lib/services/password-reset";

/**
 * Starts staff password recovery by emailing a six-digit code to the staff
 * address. The reply is the same for every address, so it does not reveal which
 * emails are staff accounts.
 */
export const POST = apiRoute(async (request) => {
  assertSameOrigin(request);
  const input = await readJson(request, forgotPasswordSchema);
  const started = await startPasswordReset({
    email: input.email,
    ip: clientIp(request),
  });
  return json(started, { status: 202 });
});
