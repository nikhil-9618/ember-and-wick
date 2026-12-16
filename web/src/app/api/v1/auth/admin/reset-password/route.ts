import { assertSameOrigin, apiRoute, clientIp, json, readJson } from "@/lib/http";
import { resetPasswordSchema } from "@/lib/validation";
import { resetPassword } from "@/lib/services/password-reset";

/**
 * Finishes staff password recovery with the code emailed to the staff address.
 * A correct code sets the new password and signs every other device out.
 */
export const POST = apiRoute(async (request) => {
  assertSameOrigin(request);
  const input = await readJson(request, resetPasswordSchema);
  await resetPassword({
    challengeId: input.challengeId,
    code: input.code,
    newPassword: input.newPassword,
    ip: clientIp(request),
  });
  return json({ ok: true });
});
