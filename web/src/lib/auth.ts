import { cookies } from "next/headers";
import { randomId, randomToken, sha256Hex } from "./crypto";
import { forbidden, unauthenticated } from "./errors";
import { getDb } from "./db";
import type { Store } from "./db";
import { can, isStaffRole, roleLabel, type Capability, type Need, type Role } from "./permissions";
import { recordAudit } from "./services/audit";

export const SESSION_COOKIE = "ew_session";
/** The staff panel uses its own cookie, so a storefront session is never an admin session. */
export const ADMIN_SESSION_COOKIE = "ew_admin_session";
export type SessionScope = "customer" | "admin";
const SESSION_TTL_DAYS = 30;
/** Staff sessions are short: a leaked operator token stops working in a day. */
const STAFF_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export type { Role, StaffRole } from "./permissions";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  role: Role;
  created_at: string;
}

export interface AuthContext {
  user: SessionUser;
  sessionId: string;
  via: "cookie" | "bearer";
  scope: SessionScope;
}

interface SessionRow extends SessionUser {
  session_id: string;
  expires_at: string;
  revoked_at: string | null;
}

export async function createSession(
  db: Store,
  userId: string,
  userAgent: string | null,
  scope: SessionScope = "customer",
): Promise<{ token: string; expiresAt: string; sessionId: string }> {
  const token = randomToken(32);
  const sessionId = await sha256Hex(token);
  const now = new Date();
  // A customer keeps a 30-day session; a staff account gets a short one (EW-08).
  const account = await db.users.findOne({ _id: userId });
  const ttlMs = account && isStaffRole(account.role) ? STAFF_SESSION_TTL_MS : SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(now.getTime() + ttlMs).toISOString();

  await db.sessions.deleteMany({
    user_id: userId,
    $or: [{ expires_at: { $lt: now.toISOString() } }, { revoked_at: { $ne: null } }],
  } as any);
  await db.sessions.insertOne({
    _id: sessionId,
    user_id: userId,
    created_at: now.toISOString(),
    expires_at: expiresAt,
    revoked_at: null,
    user_agent: userAgent,
    scope,
  } as any);

  return { token, expiresAt, sessionId };
}

export async function revokeSession(sessionId: string): Promise<void> {
  const db = await getDb();
  await db.sessions.updateOne(
    { _id: sessionId },
    { $set: { revoked_at: new Date().toISOString() } },
  );
}

export interface ResolvedSession {
  user: SessionUser;
  sessionId: string;
  scope: SessionScope;
}

/**
 * Reads one session. `expectedScope` makes a staff cookie useless on the
 * storefront and a storefront cookie useless in the panel. Sessions created
 * before the scope field existed count as customer sessions.
 */
async function sessionForToken(token: string, expectedScope?: SessionScope): Promise<ResolvedSession | null> {
  if (!token || token.length < 20) return null;
  const db = await getDb();
  const sessionId = await sha256Hex(token);
  const session = await db.sessions.findOne({ _id: sessionId });
  if (!session) return null;
  if (session.revoked_at) return null;
  if (new Date(session.expires_at).getTime() < Date.now()) return null;

  const scope: SessionScope = (session as any).scope === "admin" ? "admin" : "customer";
  if (expectedScope && scope !== expectedScope) return null;

  const user = await db.users.findOne({ _id: session.user_id });
  if (!user) return null;
  return {
    user: {
      id: user._id,
      email: user.email,
      name: user.name,
      phone: user.phone,
      role: user.role,
      created_at: user.created_at,
    },
    sessionId,
    scope,
  };
}

export async function userForToken(token: string): Promise<SessionUser | null> {
  const resolved = await sessionForToken(token);
  return resolved?.user ?? null;
}

function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const [scheme, value] = header.split(" ");
  if (!scheme || scheme.toLowerCase() !== "bearer" || !value) return null;
  return value.trim();
}

function requestCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export function cookieToken(request: Request): string | null {
  return requestCookie(request, SESSION_COOKIE);
}

export async function resolveAuth(request: Request): Promise<AuthContext | null> {
  // The staff cookie is checked first, so the panel always uses its own session.
  const adminToken = requestCookie(request, ADMIN_SESSION_COOKIE);
  if (adminToken) {
    const resolved = await sessionForToken(adminToken, "admin");
    if (resolved) {
      return { user: resolved.user, sessionId: resolved.sessionId, via: "cookie", scope: "admin" };
    }
  }

  const bearer = bearerToken(request);
  if (bearer) {
    const resolved = await sessionForToken(bearer);
    if (!resolved) return null;
    return { user: resolved.user, sessionId: resolved.sessionId, via: "bearer", scope: resolved.scope };
  }

  const token = requestCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const resolved = await sessionForToken(token, "customer");
  if (!resolved) return null;
  return { user: resolved.user, sessionId: resolved.sessionId, via: "cookie", scope: "customer" };
}

export async function requireUser(request: Request): Promise<AuthContext> {
  const auth = await resolveAuth(request);
  if (!auth) throw unauthenticated();
  return auth;
}

/**
 * Role-based authorization for an API request. `need` defaults to read, so a
 * handler that changes data asks for "write" (or "manage" when the PRD gives the
 * capability to full access only, such as approving a refund).
 */
export async function requireCapability(
  request: Request,
  capability: Capability,
  need: Need = "read",
): Promise<AuthContext> {
  const auth = await requireUser(request);
  if (!can(auth.user.role, capability, need)) {
    await auditDenial(auth, capability, need, request);
    throw forbidden("Your role does not include this action.");
  }
  return auth;
}

/**
 * A permission denial is an accountability event (PRD §5). The audit write must
 * never replace the 403 it describes, so a failing log is swallowed here only.
 */
async function auditDenial(
  auth: AuthContext,
  capability: Capability,
  need: Need,
  request: Request,
): Promise<void> {
  try {
    await recordAudit({
      actor: { id: auth.user.id, email: auth.user.email },
      action: "authz.denied",
      entityType: "permission",
      entityId: capability,
      summary: `${roleLabel(auth.user.role)} denied ${need} on ${capability}`,
      detail: { capability, need, method: request.method, path: new URL(request.url).pathname },
    });
  } catch {
    // Logging is best-effort here; the request is already being refused.
  }
}

/**
 * Capability guard that derives the need from the HTTP method: reads need
 * `read`, every mutation needs `write`. Approvals ask for `manage` explicitly.
 */
export async function requireAdminCapability(
  request: Request,
  capability: Capability,
): Promise<AuthContext> {
  const need: Need = request.method === "GET" || request.method === "HEAD" ? "read" : "write";
  return requireCapability(request, capability, need);
}

/** Any staff role; used by endpoints every operator may read. */
export async function requireStaff(request: Request): Promise<AuthContext> {
  const auth = await requireUser(request);
  if (!isStaffRole(auth.user.role)) throw forbidden("Admin access required.");
  // A browser session must come from the staff portal. A bearer token is an API
  // credential and keeps its existing contract.
  if (auth.via === "cookie" && auth.scope !== "admin") {
    throw forbidden("Sign in at the staff portal.");
  }
  return auth;
}

/** Super Admin only (the old `admin` role). */
export async function requireAdmin(request: Request): Promise<AuthContext> {
  return requireCapability(request, "settings", "read");
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const resolved = await sessionForToken(token, "customer");
    return resolved?.user ?? null;
  } catch {
    return null;
  }
}

/** The staff panel reads only the staff cookie. */
export async function getStaffUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const resolved = await sessionForToken(token, "admin");
    return resolved?.user ?? null;
  } catch {
    return null;
  }
}

/** The current session from either cookie, used by sign-out. */
export async function getSignedInSessions(): Promise<ResolvedSession[]> {
  const jar = await cookies();
  const found: ResolvedSession[] = [];
  const adminToken = jar.get(ADMIN_SESSION_COOKIE)?.value;
  const customerToken = jar.get(SESSION_COOKIE)?.value;
  for (const [token, expected] of [
    [adminToken, "admin"],
    [customerToken, "customer"],
  ] as const) {
    if (!token) continue;
    try {
      const resolved = await sessionForToken(token, expected);
      if (resolved) found.push(resolved);
    } catch {
      // An unreachable database is treated as no session here; sign-out still clears the cookies.
    }
  }
  return found;
}

function cookieHeader(name: string, value: string, expiresAt: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Expires=${new Date(
    expiresAt,
  ).toUTCString()}${secure}`;
}

export function sessionCookie(token: string, expiresAt: string): string {
  return cookieHeader(SESSION_COOKIE, token, expiresAt);
}

export function adminSessionCookie(token: string, expiresAt: string): string {
  return cookieHeader(ADMIN_SESSION_COOKIE, token, expiresAt);
}

export function clearedSessionCookie(): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export function clearedAdminSessionCookie(): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${ADMIN_SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export async function touchCartForUser(userId: string): Promise<string> {
  const db = await getDb();
  const existing = await db.carts.findOne({ user_id: userId });
  if (existing) return existing._id;
  const id = randomId("cart");
  const now = new Date().toISOString();
  await db.carts.insertOne({ _id: id, user_id: userId, created_at: now, updated_at: now } as any);
  return id;
}
