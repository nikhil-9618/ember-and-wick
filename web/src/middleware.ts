import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Stamp every response with a request id so errors and support tickets can be
 * correlated with log lines (SEC-9, C13). The id is reused when the caller
 * already sent one, and is exposed on the request to downstream handlers.
 */
export function middleware(request: NextRequest) {
  const requestId = request.headers.get("x-request-id") || crypto.randomUUID();
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-request-id", requestId);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("X-Request-Id", requestId);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)"],
};
