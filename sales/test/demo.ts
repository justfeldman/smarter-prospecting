/** npm run demo: the whole board on this computer without any account. Everything is forgotten when it stops. */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { openDatabase, PASSWORD, serve } from "./fake-supabase.ts";

const { url, server } = await serve(await openDatabase());
console.log(
  `\nOpen http://localhost:3200 and sign in as robin@sales.example with the password: ${PASSWORD}\n`,
);
// Started without npx in between, so that stopping this stops the website too.
const next = fileURLToPath(
  new URL("../node_modules/next/dist/bin/next", import.meta.url),
);
const app = spawn(process.execPath, [next, "dev", "-p", "3200"], {
  stdio: "inherit",
  env: { ...process.env, SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: "demo" },
});
app.on("exit", () => server.close(() => process.exit()));
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => app.kill());
