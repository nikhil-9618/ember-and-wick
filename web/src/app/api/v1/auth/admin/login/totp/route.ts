import { apiRoute, assertSameOrigin, clientIp, json, readJson } from "@/lib/http";
import { loginSecondFactorSchema } from "@/lib/validation";
import { adminSessionCookie } from "@/lib/auth";
import { completeAdminLoginChallenge } from "@/lib/services/totp";

/**
 * Second step of the staff sign-in. A correct code from the authenticator app
 * (or one unused recovery code) turns the challenge into an admin session.
 * When the challenge also carried a new key, this call turns the authenticator
 * on and returns the recovery codes once.
 */
export const POST = apiRoute(async (request) => {
  assertSameOrigin(request);
  const input = await readJson(request, loginSecondFactorSchema);
  const result = await completeAdminLoginChallenge({
    challenge: input.challenge,
    code: input.code,
    userAgent: request.headers.get("user-agent"),
    ip: clientIp(request),
  });

  return json(
    {
      user: {
        id: result.user.id,
        email: result.user.email,
        name: result.user.name,
        phone: result.user.phone,
        role: result.user.role,
      },
      token: result.token,
      expiresAt: result.expiresAt,
      recoveryCodes: result.recoveryCodes ?? null,
    },
    { headers: { "Set-Cookie": adminSessionCookie(result.token, result.expiresAt) } },
  );
});
