import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Opening the site or the installed app on a phone or tablet starts with Ask Kairos (computers: app/page.tsx).
  redirects: async () => [
    {
      source: "/",
      has: [{ type: "header", key: "user-agent", value: ".*(?:Mobi|Android|iPhone|iPad).*" }],
      destination: "/ask",
      permanent: false,
    },
  ],
  // Lets a phone on the same Wi-Fi open the development server (npm run dev, "Network" address).
  allowedDevOrigins: ["192.168.*.*"],
  // The browser must always check for a newer service worker.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
  // Files the report PDF reads at run time (fonts, logo) must travel with that route.
  outputFileTracingIncludes: {
    "/api/reports/*": ["./lib/report/fonts/*.ttf", "./public/kairos-logo-dark.png"],
  },
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
