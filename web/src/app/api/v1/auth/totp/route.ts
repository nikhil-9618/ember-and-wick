import { apiRoute, assertSameOrigin, json, readJson } from "@/lib/http";
import { requireStaff } from "@/lib/auth";
import { totpConfirmSchema, totpDisableSchema } from "@/lib/validation";
import { confirmTotpEnrollment, disableTotp, startTotpEnrollment, totpStatus } from "@/lib/services/totp";

/** The caller's own second-factor state. Staff accounts only. */
export const GET = apiRoute(async (request) => {
  const auth = await requireStaff(request);
  return json(await totpStatus(auth.user.id));
});

/**
 * Issues a new authenticator secret. Nothing is enforced until the app produces
 * a correct code, so a half-finished setup cannot lock anyone out.
 */
export const POST = apiRoute(async (request) => {
  assertSameOrigin(request);
  const auth = await requireStaff(request);
  return json(await startTotpEnrollment(auth.user.id));
});

/** Confirms the app works, turns the factor on and returns recovery codes once. */
export const PUT = apiRoute(async (request) => {
  assertSameOrigin(request);
  const auth = await requireStaff(request);
  const input = await readJson(request, totpConfirmSchema);
  const result = await confirmTotpEnrollment(auth.user.id, input.code, auth.sessionId);
  return json({ enabled: true, enabledAt: result.enabledAt, recoveryCodes: result.recoveryCodes });
});

/** Turns the factor off, with a code that proves the person holds it. */
export const DELETE = apiRoute(async (request) => {
  assertSameOrigin(request);
  const auth = await requireStaff(request);
  const input = await readJson(request, totpDisableSchema);
  await disableTotp(auth.user.id, input.code, auth.sessionId);
  return json({ enabled: false });
});
