import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // They have compiled parts that cannot be bundled.
  serverExternalPackages: ["@duckdb/node-api", "@electric-sql/pglite", "pg"],
  // Where the pipeline used to be.
  redirects: async () => [
    { source: "/clients", destination: "/pipeline", permanent: false },
  ],
  turbopack: {
    root: import.meta.dirname,
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
