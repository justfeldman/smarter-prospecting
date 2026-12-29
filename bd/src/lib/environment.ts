/** What differs between the app and its preview, which runs in a browser page without a server. */
export const READS_WEB = true;
/** The app signs in to Gmail itself. The preview uses the person's connection on claude.ai. */
export const OWN_PASSWORD = true;
export const MAP_WORKER = "/map/maplibre-gl-worker.mjs";
export const MAP_STYLE: string | import("maplibre-gl").StyleSpecification =
  "https://tiles.openfreemap.org/styles/positron";
