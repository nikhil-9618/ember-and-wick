import type { NextConfig } from "next";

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
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          // A hosted preview is shown inside an iframe from another origin, so
          // the frame guard is only applied to real deployments.
          ...(process.env.PREVIEW_HOST
            ? []
            : [{ key: "X-Frame-Options", value: "SAMEORIGIN" }]),
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
        ],
      },
    ];
  },
};

export default nextConfig;
