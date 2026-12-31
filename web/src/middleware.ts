import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * A fresh nonce for every response. Next.js reads the nonce from the
 * `Content-Security-Policy` request header and applies it to its own inline
 * scripts; JSON-LD and other custom inline scripts must read the same value
 * from the `x-nonce` header and set `nonce`.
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

  const policy = contentSecurityPolicy(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-request-id", requestId);
  requestHeaders.set("x-nonce", nonce);
  // Next.js takes the nonce for its own inline scripts from this request
  // header. Without it, the browser blocks those scripts and the page does
  // not hydrate.
  requestHeaders.set("Content-Security-Policy", policy);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("X-Request-Id", requestId);
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)"],
};
