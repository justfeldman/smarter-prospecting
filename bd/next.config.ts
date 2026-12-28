import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // They have compiled parts that cannot be bundled.
  serverExternalPackages: ["@duckdb/node-api", "@electric-sql/pglite", "pg"],
  turbopack: {
    root: import.meta.dirname,
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
