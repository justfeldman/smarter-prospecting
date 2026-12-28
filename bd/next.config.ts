import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // It has a compiled part that cannot be bundled.
  serverExternalPackages: ["@duckdb/node-api"],
  turbopack: {
    root: import.meta.dirname,
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
