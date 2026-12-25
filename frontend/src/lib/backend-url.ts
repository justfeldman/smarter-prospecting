/** Read on the server only, and at build time for the /api rewrite. */
export const BACKEND_URL = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";
