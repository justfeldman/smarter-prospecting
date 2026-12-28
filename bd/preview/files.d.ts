declare module "*.pbf" {
  const bytes: Uint8Array;
  export default bytes;
}
declare module "land.json" {
  const data: unknown;
  export default data;
}
declare module "roads.json" {
  const data: unknown;
  export default data;
}
declare module "cities.json" {
  const data: unknown;
  export default data;
}
declare module "sql.js/dist/sql-wasm-inline.js" {
  export { default } from "sql.js";
}
