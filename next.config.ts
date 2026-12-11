import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets CI and local test runs build into their own folder (e.g. .next-ci)
  // without touching the .next a running `next dev` is serving from.
  distDir: process.env.NEXT_DIST_DIR || ".next",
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
