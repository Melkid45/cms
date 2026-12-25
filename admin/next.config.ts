import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  devIndicators: false,
  // Our small server builds beside the running website: types are checked before a release instead.
  typescript: { ignoreBuildErrors: process.env.CMS_SKIP_TYPE_CHECK === "1" },
  // Dev only: script addresses change with this number, so browsers drop the copies they already keep.
  ...(process.env.NODE_ENV === "production" ? {} : { deploymentId: "dev-3" }),
  // Dev only: lets the local dev server work through a Cloudflare quick tunnel.
  allowedDevOrigins: ["*.trycloudflare.com", "crm.harbstone.dev"],
  poweredByHeader: false,
  // Baseline browser protections for the admin and the public pages.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=()",
          },
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
          },
          ...(process.env.NODE_ENV === "production"
            ? [
                {
                  key: "Strict-Transport-Security",
                  value: "max-age=63072000; includeSubDomains",
                },
              ]
            : []),
        ],
      },
      {
        // The courier's phone sends its position from the shop orders screen (order flow); voice
        // answers in the order chat and the consultation. A page opened without a reload keeps the
        // policy of the first one, so all of them have the same. This origin only.
        source: "/(dashboard|login|open|order|onboarding)/:path*",
        headers: [
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(self), geolocation=(self), payment=()",
          },
        ],
      },
      // Dev only: the tunnel's cache would keep changed scripts in visitors' browsers for hours.
      ...(process.env.NODE_ENV === "production"
        ? []
        : [
            {
              source: "/_next/static/:path*",
              headers: [
                { key: "Cache-Control", value: "private, no-store" },
                { key: "CDN-Cache-Control", value: "no-store" },
              ],
            },
          ]),
      {
        // Self-hosted website fonts (app/site/site-fonts.css): file names carry a content hash.
        source: "/fonts/:file*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        // Admin screens and API answers stay out of search engines.
        source: "/(dashboard|login|api/builder)/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
  // The proxy cuts a longer request body without an error (default 10 MB); videos go up to 30 MB.
  experimental: { proxyClientMaxBodySize: "32mb" },
  distDir: process.env.CMS_BUILD_DIRECTORY || ".next",
  turbopack: { root: path.resolve(__dirname, "..") },
  outputFileTracingRoot: path.resolve(__dirname, ".."),
};

export default nextConfig;
