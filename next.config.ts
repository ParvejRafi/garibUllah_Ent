import type { NextConfig } from "next";

// Static export: the app is plain files, so it can be hosted for free
// (Cloudflare Pages). All business rules live in the browser code (Stage 1)
// and in database functions (Stage 2 onwards).
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  // Dev server only: let a phone on the same home/shop Wi-Fi open the test link.
  allowedDevOrigins: ["192.168.*.*"],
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
