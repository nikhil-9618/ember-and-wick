import { assertSameOrigin, apiRoute, clientIp, json, readJson } from "@/lib/http";
import { adminResetPasswordSchema } from "@/lib/validation";
import { completeAdminPasswordReset } from "@/lib/services/totp";

/**
 * Finishes staff password recovery. A correct authenticator code (or one unused
 * recovery code) sets the new password and signs every other device out.
 */
export const POST = apiRoute(async (request) => {
  assertSameOrigin(request);
  const input = await readJson(request, adminResetPasswordSchema);
  await completeAdminPasswordReset({
    challenge: input.challenge,
    code: input.code,
    newPassword: input.newPassword,
    ip: clientIp(request),
  });
  return json({ ok: true });
});
