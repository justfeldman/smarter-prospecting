import land from "land.json";
import cities from "cities.json";
import roads from "roads.json";
import type { StyleSpecification } from "maplibre-gl";

export const READS_WEB = false;
export const OWN_PASSWORD = false;
export const MAP_WORKER = new URL("map-worker.js", document.baseURI).href;

type Data = GeoJSON.FeatureCollection;
/** Natural Earth outlines, because the page may not load map tiles. */
export const MAP_STYLE: StyleSpecification = {
  version: 8,
  glyphs: "local://{fontstack}/{range}",
  sources: {
    land: {
      type: "geojson",
      data: land as Data,
      attribution: "Natural Earth, Overture Maps",
    },
    roads: { type: "geojson", data: roads as Data },
    cities: { type: "geojson", data: cities as Data },
  },
  layers: [
    {
      id: "water",
      type: "background",
      paint: { "background-color": "#cfdfe0" },
    },
    {
      id: "land",
      type: "fill",
      source: "land",
      paint: {
        "fill-color": [
          "match",
          ["get", "c"],
          ["CA", "AU", "US"],
          "#f7f8f6",
          "#e9edeb",
        ],
      },
    },
    {
      id: "borders",
      type: "line",
      source: "land",
      paint: { "line-color": "#c3cfcc", "line-width": 1 },
    },
    {
      id: "roads",
      type: "line",
      source: "roads",
      minzoom: 5,
      paint: {
        "line-color": "#d9d3c4",
        "line-width": ["interpolate", ["linear"], ["zoom"], 5, 0.6, 12, 4],
      },
    },
    ...[
      { from: 1, rank: 2 },
      { from: 5, rank: 5 },
      { from: 6.5, rank: 20 },
    ].map(
      ({ from, rank }, index, all): StyleSpecification["layers"][number] => ({
        id: `cities-${from}`,
        type: "symbol",
        source: "cities",
        minzoom: from,
        filter: [
          "all",
          ["<=", ["get", "r"], rank],
          [">", ["get", "r"], all[index - 1]?.rank ?? -1],
        ],
        layout: {
          "text-field": ["get", "n"],
          "text-font": ["Noto Sans Regular"],
          "text-size": 12,
          "text-anchor": "bottom",
          "text-offset": [0, -1.2],
        },
        paint: {
          "text-color": "#4c5b58",
          "text-halo-color": "#ffffff",
          "text-halo-width": 1.5,
        },
      }),
    ),
  ],
};
