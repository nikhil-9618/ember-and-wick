import { apiRoute, assertSameOrigin, clientIp, json, readJson } from "@/lib/http";
import { loginSchema } from "@/lib/validation";
import { adminSessionCookie } from "@/lib/auth";
import { loginWithPassword } from "@/lib/services/login";

/**
 * Staff sign-in, separate from the storefront sign-in.
 *
 * A customer account gets the same generic 401 as a wrong password, so the
 * staff portal does not reveal which addresses are staff. A staff account never
 * gets a session from this step: it gets a five-minute challenge for an
 * authenticator code, or an enrolment challenge when no authenticator is set up
 * yet. This handler never sets the customer cookie.
 */
export const POST = apiRoute(async (request) => {
  assertSameOrigin(request);
  const input = await readJson(request, loginSchema);
  const result = await loginWithPassword({
    email: input.email,
    password: input.password,
    ip: clientIp(request),
    userAgent: request.headers.get("user-agent"),
    scope: "admin",
  });

  if (result.secondFactorRequired) {
    return json({
      secondFactorRequired: true,
      enrolmentRequired: Boolean(result.enrolmentRequired),
      challenge: result.challenge,
      expiresAt: result.expiresAt,
      secret: result.secret,
      otpauthUri: result.otpauthUri,
    });
  }

  // Kept for completeness; the admin scope always asks for a second factor.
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
    { headers: { "Set-Cookie": adminSessionCookie(result.token, result.expiresAt) } },
  );
});
