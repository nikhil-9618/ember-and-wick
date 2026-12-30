import { ZodError, type ZodSchema } from "zod";
import { ApiError, badRequest, forbidden } from "./errors";

export interface JsonOptions {
  status?: number;
  headers?: Record<string, string>;
  cache?: "no-store" | "public";
}

export function json(data: unknown, options: JsonOptions = {}): Response {
  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    ...(options.cache === "public"
      ? { "Cache-Control": "public, max-age=30, stale-while-revalidate=60" }
      : { "Cache-Control": "no-store", Vary: "Authorization, Cookie" }),
    ...options.headers,
  };
  return new Response(JSON.stringify(data), { status: options.status ?? 200, headers });
}

export function errorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    return json(
      { error: { code: error.code, message: error.message, details: error.details ?? null } },
      { status: error.status },
    );
  }
  if (error instanceof ZodError) {
    return json(
      {
        error: {
          code: "validation_error",
          message: "Some fields need attention.",
          details: error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
        },
      },
      { status: 422 },
    );
  }
  // Never leak internals or customer data to the client.
  return json({ error: { code: "internal_error", message: "Something went wrong. Please try again." } }, { status: 500 });
}

type Handler<C> = (request: Request, context: C) => Promise<Response>;

/** Wraps a route handler so every thrown error becomes a consistent JSON error. */
export function apiRoute<C>(handler: Handler<C>): Handler<C> {
  return async (request, context) => {
    const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
    try {
      const response = await handler(request, context);
      if (!response.headers.has("X-Request-Id")) response.headers.set("X-Request-Id", requestId);
      return response;
    } catch (error) {
      console.error("[api]", requestId, error instanceof Error ? error.message : "unknown");
      const response = errorResponse(error);
      response.headers.set("X-Request-Id", requestId);
      return response;
    }
  };
}

export const MAX_BODY_BYTES = 100 * 1024;
/**
 * Nesting and node limits keep a schema parse bounded even when the JSON is
 * small enough to pass the byte check. Zod 4.6.7 fixed the unbounded-issue
 * advisory (GHSA-mrhx-c7xc-m3w5), but a schema can still do more work than the
 * byte size suggests, so the limits stay as defense in depth.
 */
export const MAX_JSON_DEPTH = 12;
export const MAX_JSON_NODES = 5000;

function assertJsonShape(value: unknown, depth: number, budget: { nodes: number }): void {
  budget.nodes += 1;
  if (budget.nodes > MAX_JSON_NODES) throw badRequest("Request body is too complex.");
  if (depth > MAX_JSON_DEPTH) throw badRequest("Request body is nested too deeply.");
  if (Array.isArray(value)) {
    for (const entry of value) assertJsonShape(entry, depth + 1, budget);
    return;
  }
  if (value && typeof value === "object") {
    for (const entry of Object.values(value as Record<string, unknown>)) {
      assertJsonShape(entry, depth + 1, budget);
    }
  }
}

export async function readJson<T>(request: Request, schema: ZodSchema<T>): Promise<T> {
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > MAX_BODY_BYTES) throw badRequest("Request body is too large.");
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw badRequest("Request body is too large.");
  if (!text.trim()) throw badRequest("A JSON body is required.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw badRequest("Request body must be valid JSON.");
  }
  assertJsonShape(parsed, 0, { nodes: 0 });
  return schema.parse(parsed);
}

/**
 * CSRF defence for cookie-authenticated mutations. Browser requests always send
 * Origin for POST/PATCH/DELETE; native app requests use bearer tokens and are
 * exempt because the browser cannot attach a cookie on their behalf.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  const secFetchSite = (request.headers.get("sec-fetch-site") ?? "").toLowerCase();
  const cookieHeader = request.headers.get("cookie") ?? "";
  const hasSessionCookie = /(?:^|;\s*)(ew_session|ew_admin_session)=/.test(cookieHeader);
  const hasBearer = Boolean(request.headers.get("authorization"));
  const cookieAuth = hasSessionCookie && !hasBearer;

  // Cookie-authenticated writes must not be cross-site, and they must carry an
  // Origin or Sec-Fetch-Site header so the browser's site context is visible.
  if (cookieAuth) {
    if (secFetchSite === "cross-site") throw forbidden("Cross-origin request blocked.");
    if (!origin && !secFetchSite) throw forbidden("Cross-origin request blocked.");
  }

  if (!origin) return;
  // A reverse proxy can rewrite the Host header, so the browser Origin no longer
  // matches it (hosted previews do this). TRUSTED_ORIGINS is an explicit
  // allowlist of extra origins, for example the preview URL. It is empty in
  // production, so the normal Host comparison stays the only rule there.
  if (trustedOrigins().includes(origin.replace(/\/$/, ""))) return;
  const host = request.headers.get("host");
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw forbidden("Invalid request origin.");
  }
  if (!host || originHost !== host) throw forbidden("Cross-origin request blocked.");
}

/**
 * The client address, read only from a header a trusted proxy sets (EW-06).
 *
 * `cf-connecting-ip` is trusted only when TRUSTED_PROXY=cloudflare says this
 * deployment is behind Cloudflare. Otherwise the rightmost `x-forwarded-for` hop
 * is used, because that is the one the platform proxy appended; the leftmost hop
 * is whatever the client sent and can be forged on every request. When neither
 * header is present, all callers share one bucket rather than none.
 */
export function clientIp(request: Request): string {
  if ((process.env.TRUSTED_PROXY ?? "").toLowerCase() === "cloudflare") {
    const cloudflare = request.headers.get("cf-connecting-ip");
    if (cloudflare && cloudflare.trim()) return cloudflare.trim();
  }
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded
      .split(",")
      .map((hop) => hop.trim())
      .filter(Boolean);
    const last = hops[hops.length - 1];
    if (last) return last;
  }
  const real = request.headers.get("x-real-ip");
  if (real && real.trim()) return real.trim();
  return "unknown";
}

/** Extra origins allowed to call the API, from the TRUSTED_ORIGINS env var. */
export function trustedOrigins(): string[] {
  return (process.env.TRUSTED_ORIGINS ?? "")
    .split(",")
    .map((value) => value.trim().replace(/\/$/, ""))
    .filter(Boolean);
}

export function getSearchParams(url: string): URLSearchParams {
  return new URL(url).searchParams;
}
