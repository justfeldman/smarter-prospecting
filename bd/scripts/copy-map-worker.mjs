// The map draws in a web worker, which the browser loads as separate files.
import { cpSync, mkdirSync } from "node:fs";

mkdirSync("public/map", { recursive: true });
for (const file of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) {
  cpSync(`node_modules/maplibre-gl/dist/${file}`, `public/map/${file}`);
}
