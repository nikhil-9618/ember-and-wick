import { apiRoute, assertSameOrigin, clientIp, json, readJson } from "@/lib/http";
import { loginSecondFactorSchema } from "@/lib/validation";
import { sessionCookie } from "@/lib/auth";
import { completeLoginChallenge } from "@/lib/services/totp";

/**
 * Second step of a customer sign-in when that account already has an
 * authenticator: the password step returned a challenge, and a valid code (or
 * recovery code) turns it into a session. The challenge is single use and
 * expires after five minutes. Staff sign-in does not use this route.
 */
export const POST = apiRoute(async (request) => {
  assertSameOrigin(request);
  const input = await readJson(request, loginSecondFactorSchema);
  const result = await completeLoginChallenge({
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
    },
    { headers: { "Set-Cookie": sessionCookie(result.token, result.expiresAt) } },
  );
});
