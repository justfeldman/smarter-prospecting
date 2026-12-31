import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
const database = process.env.SUPABASE_URL
  ? new URL(process.env.SUPABASE_URL).origin
  : "https://*.supabase.co";

const nextConfig: NextConfig = {
  turbopack: { root: import.meta.dirname },
  poweredByHeader: false,
  // The board is one plain page in public/.
  rewrites: async () => [{ source: "/", destination: "/index.html" }],
  headers: async () => [
    {
      source: "/(.*)",
      headers: [
        {
          key: "Content-Security-Policy",
          value: `default-src 'none'; script-src 'self'${isDev ? " 'unsafe-eval'" : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ${database}; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`,
        },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "no-referrer" },
      ],
    },
  ],
};

export default nextConfig;
