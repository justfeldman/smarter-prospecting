/** What differs between the app and its preview, which runs in a browser page without a server. */
export const READS_WEB = true;
export const MAP_WORKER = "/map/maplibre-gl-worker.mjs";
export const MAP_STYLE: string | import("maplibre-gl").StyleSpecification =
  "https://tiles.openfreemap.org/styles/positron";
