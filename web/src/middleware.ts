import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * A fresh nonce for every response. Next.js reads the `x-nonce` request
 * header and applies it to its own inline scripts; JSON-LD and other custom
 * inline scripts must read the same value from `headers()` and set `nonce`.
 */
function contentSecurityPolicy(nonce: string): string {
  const preview = Boolean(process.env.PREVIEW_HOST);
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' https://checkout.razorpay.com`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com",
    "frame-src https://api.razorpay.com https://checkout.razorpay.com",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "media-src 'self'",
    "form-action 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    ...(preview ? [] : ["frame-ancestors 'self'"]),
  ];
  return directives.join("; ");
}

export function middleware(request: NextRequest) {
  const requestId = request.headers.get("x-request-id") || crypto.randomUUID();
  const nonce = crypto.randomUUID().replace(/-/g, "");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-request-id", requestId);
  requestHeaders.set("x-nonce", nonce);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("X-Request-Id", requestId);
  response.headers.set("Content-Security-Policy", contentSecurityPolicy(nonce));
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)"],
};
