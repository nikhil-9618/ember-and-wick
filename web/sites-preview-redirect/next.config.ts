import type { NextConfig } from "next";

/**
 * The store needs MongoDB, which a Cloudflare Worker cannot reach, so the
 * Freebuff Sites preview forwards to the deployment that runs it. Next resolves
 * these redirects in its routing layer, before any page is rendered, so nothing
 * on this Worker has to touch a database.
 */
const TARGET = "https://ember-and-wick.vercel.app";

const nextConfig: NextConfig = {
  async redirects() {
    return [{ source: "/:path*", destination: `${TARGET}/:path*`, permanent: false }];
  },
};

export default nextConfig;
