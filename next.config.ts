// next.config.ts — Next.js settings.
// Next's optional "cacheComponents" mode is deliberately off: every page must show fresh
// database content, and forms must not keep old state when someone navigates back.
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The PDF code opens these font files while running, so they must be uploaded with it.
  outputFileTracingIncludes: { "/**": ["./assets/fonts/*.ttf"] },
  turbopack: {
    // Runs Tailwind on our CSS files.
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default nextConfig;
