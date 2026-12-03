import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: { unoptimized: true },
  async headers() {
    return [
      { source: "/connect-sw.js", headers: [{ key: "Cache-Control", value: "no-cache" },
        { key: "Service-Worker-Allowed", value: "/" }] },
      { source: "/connect/:path*", headers: [{ key: "Cache-Control", value: "private, no-store" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      ...["/portal/:path*", "/admin/:path*", "/workspace"].map((source) => ({ source, headers: [
        { key: "Cache-Control", value: "private, no-store, max-age=0, must-revalidate" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ] })),
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Content-Security-Policy", value: "object-src 'none'; base-uri 'self'; frame-ancestors 'none'" },
          {
            key: "Content-Security-Policy-Report-Only",
            value: [
              "default-src 'self'",
              "script-src 'self' https://app.cal.com https://cal.com https://static.cloudflareinsights.com",
              "style-src 'self'",
              "img-src 'self' data: blob:",
              "font-src 'self'",
              "connect-src 'self' https://api.cal.com https://cloudflareinsights.com",
              "frame-src https://www.google.com https://app.cal.com https://cal.com",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "frame-ancestors 'none'",
            ].join("; "),
          },
        ],
      },
      {
        source: "/quotation/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
        ],
      },
      ...["/portal/:path*", "/admin/:path*"].map(source=>({source,headers:[
        { key:"Permissions-Policy", value:"camera=(), microphone=(self), geolocation=()" },
      ]})),
      {
        source: "/api/quotations/share/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
        ],
      },
    ];
  },
};

export default function config(phase: string): NextConfig {
  // Next's development proxy supplies D1/R2 bindings. It cannot load the
  // custom Worker's internal Durable Object. Preview messaging in Wrangler.
  // Production builds need no proxy: OpenNext supplies bindings at runtime.
  if (phase === PHASE_DEVELOPMENT_SERVER) void initOpenNextCloudflareForDev();
  return nextConfig;
}
