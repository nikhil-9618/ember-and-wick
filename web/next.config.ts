import type { NextConfig } from "next";

/**
 * Content Security Policy.
 *
 * The enforced policy only contains directives that cannot break a legitimate
 * page: it blocks plugins and `<base>` hijacking, limits form posts to this
 * origin, and stamps the frame guard into the document itself. The full policy
 * is sent as Report-Only first, because the Razorpay checkout script and
 * Next.js's inline bootstrap code must be observed in a real browser before
 * `script-src` is enforced. The next step is a nonce-based `script-src`, which
 * needs a middleware and a live payment rehearsal; that is tracked in
 * `SECURITY_DEPLOYMENT_CHECKLIST.md`.
 *
 * The preview host serves the app inside another origin's iframe, so the frame
 * directives are omitted there, exactly like the X-Frame-Options header.
 */
function contentSecurityPolicy(): { enforced: string; reportOnly: string } {
  const preview = Boolean(process.env.PREVIEW_HOST);
  const enforced = [
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(preview ? [] : ["frame-ancestors 'self'"]),
  ].join("; ");
  const reportOnly = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com",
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
  ].join("; ");
  return { enforced, reportOnly };
}

const csp = contentSecurityPolicy();

// Cross-origin reads of our own files are never needed by another site, so the
// wildcard that the platform adds to static files is tightened to our origin.
const SITE_ORIGIN = (
  process.env.NEXT_PUBLIC_APP_URL ?? "https://www.emberandwick.cv"
).replace(/\/$/, "");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // The MongoDB driver must stay outside the server bundle so its optional
  // native dependencies are resolved at runtime.
  serverExternalPackages: ["mongodb"],
  // Comma-separated so a preview can be reached through more than one host.
  allowedDevOrigins: (process.env.PREVIEW_HOST ?? "")
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean),
  images: {
    deviceSizes: [360, 420, 640, 828, 1080, 1280, 1600, 1920],
    imageSizes: [64, 96, 128, 256, 384],
    formats: ["image/avif", "image/webp"],
  },
  async headers() {
    const securityHeaders = [
      { key: "Content-Security-Policy", value: csp.enforced },
      { key: "Content-Security-Policy-Report-Only", value: csp.reportOnly },
      { key: "X-Content-Type-Options", value: "nosniff" },
      // A hosted preview is shown inside an iframe from another origin, so
      // the frame guard is only applied to real deployments.
      ...(process.env.PREVIEW_HOST
        ? []
        : [{ key: "X-Frame-Options", value: "SAMEORIGIN" }]),
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
    ];

    // Static files and generated metadata are public, so they only need to be
    // readable from this site. The platform's `Access-Control-Allow-Origin: *`
    // is replaced with the canonical origin (a browser rejects the duplicate
    // wildcard header, which is the stricter result).
    const sameOriginAsset = [
      { key: "Access-Control-Allow-Origin", value: SITE_ORIGIN },
      { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
      { key: "X-Content-Type-Options", value: "nosniff" },
    ];

    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/_next/static/:path*", headers: sameOriginAsset },
      { source: "/_next/image", headers: sameOriginAsset },
      { source: "/robots.txt", headers: sameOriginAsset },
      { source: "/sitemap.xml", headers: sameOriginAsset },
    ];
  },
};

export default nextConfig;
