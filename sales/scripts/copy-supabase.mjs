// The page loads Supabase's own library from our site, so it needs no other server for code.
import { copyFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const main = createRequire(import.meta.url).resolve("@supabase/supabase-js");
copyFileSync(
  join(dirname(main), "umd/supabase.js"),
  new URL("../public/supabase.js", import.meta.url),
);
