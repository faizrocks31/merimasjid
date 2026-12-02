import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [
    "pg",
    "@prisma/adapter-pg",
    "regenerator-runtime",
    "@pdf-lib/fontkit",
    // Serverless Chromium for receipt PDFs: must stay unbundled so its
    // compressed browser binary (bin/*.br) is found at runtime.
    "@sparticuz/chromium",
    "playwright-core",
  ],
  // The receipt PDF route reads these at runtime; make sure Vercel's file
  // tracing copies them into the function bundle.
  outputFileTracingIncludes: {
    // Keys are globs, so "[id]" must not be written literally.
    "/api/receipts/*/pdf": [
      "./node_modules/@sparticuz/chromium/bin/**",
      // playwright-core reads browsers.json (and other files) at require
      // time; the tracer misses them, which crashed the whole route on load.
      "./node_modules/playwright-core/**",
      "./public/fonts/*.ttf",
      "./public/receipt-logo.png",
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  typescript: {
    ignoreBuildErrors: true,
  },
};

export default nextConfig;
