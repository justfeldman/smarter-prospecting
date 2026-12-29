"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import {
  type GeoJSONSource,
  type LngLatBounds,
  Map as MapView,
  NavigationControl,
  setWorkerUrl,
} from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import type { Company } from "@/data/model";
import { COUNTRIES, type Country } from "@/lib/countries";
import { PIN_PATHS } from "@/features/outreach/pin-icon";
import { PIN_KEYS, PINS } from "@/features/outreach/plan";
import type { PinLook } from "./pin-looks";
import { MAP_STYLE, MAP_WORKER } from "@/lib/environment";

setWorkerUrl(MAP_WORKER);

// The map draws on a canvas, which cannot read the design tokens.
const INK = "#13221f";
const CLUSTER = "#5d6e69";
/** Nobody has contacted them yet, but they look like a strong fit. */
const HIGH = "#46564f";
const DUE = "#c0271f";

/** The picture for a pin. Its name says what is on it. */
const imageOf = (look?: PinLook) =>
  !look
    ? "none"
    : look.kind !== "none"
      ? look.kind
      : look.picked
        ? "picked"
        : look.high
          ? "high"
          : "none";

export type Bounds = {
  west: number;
  south: number;
  east: number;
  north: number;
};

export default function BusinessMap({
  country,
  companies,
  looks,
  selected,
  onPick,
  onMove,
}: {
  country: Country;
  companies: Company[];
  looks: ReadonlyMap<string, PinLook>;
  selected: Company | null;
  /** The ids under the pointer: several businesses can share one address. */
  onPick: (ids: string[]) => void;
  onMove: (bounds: Bounds) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapView | null>(null);
  const [failed, setFailed] = useState(false);
  const handlers = useRef({ onPick, onMove });
  useEffect(() => {
    handlers.current = { onPick, onMove };
  });

  const shown = useRef(country);
  useEffect(() => {
    let view: MapView;
    try {
      view = new MapView({
        container: container.current!,
        style: MAP_STYLE,
        bounds: viewOf(shown.current, container.current!),
        dragRotate: false,
        pitchWithRotate: false,
      });
    } catch {
      // The browser has no WebGL. The list still works.
      queueMicrotask(() => setFailed(true));
      return;
    }
    view.touchZoomRotate.disableRotation();
    view.addControl(new NavigationControl({ showCompass: false }), "top-right");
    const report = () => handlers.current.onMove(edges(view.getBounds()));
    view.on("moveend", report);
    view.on("load", () => {
      addLayers(view);
      setMap(view);
      report();
    });
    view.on("click", async (event) => {
      const hits = view.queryRenderedFeatures(event.point, {
        layers: ["clusters", "pins"],
      });
      const cluster = hits.find((hit) => hit.layer.id === "clusters");
      if (cluster) {
        const source = view.getSource<GeoJSONSource>("companies")!;
        const zoom = await source.getClusterExpansionZoom(
          cluster.properties.cluster_id,
        );
        view.easeTo({ center: event.lngLat, zoom });
      } else if (hits.length) {
        handlers.current.onPick([
          ...new Set(hits.map((hit) => hit.properties.id as string)),
        ]);
      }
    });
    for (const layer of ["clusters", "pins"]) {
      view.on(
        "mouseenter",
        layer,
        () => (view.getCanvas().style.cursor = "pointer"),
      );
      view.on("mouseleave", layer, () => (view.getCanvas().style.cursor = ""));
    }
    return () => view.remove();
  }, []);

  useEffect(() => {
    if (!map || shown.current === country) return;
    shown.current = country;
    map.fitBounds(viewOf(country, container.current!), { duration: 0 });
  }, [map, country]);

  useEffect(() => {
    map?.getSource<GeoJSONSource>("companies")?.setData({
      type: "FeatureCollection",
      features: companies.map(({ id, lng, lat }) => {
        const look = looks.get(id);
        return {
          type: "Feature",
          properties: {
            id,
            image: imageOf(look),
            urgent: look?.due
              ? 3
              : look?.kind === "replied"
                ? 2
                : look && !["none", "closed"].includes(look.kind)
                  ? 1
                  : 0,
          },
          geometry: { type: "Point", coordinates: [lng, lat] },
        };
      }),
    });
  }, [map, companies, looks]);

  useEffect(() => {
    if (!map) return;
    map.getSource<GeoJSONSource>("selected")?.setData({
      type: "FeatureCollection",
      features: selected
        ? [
            {
              type: "Feature",
              properties: {},
              geometry: {
                type: "Point",
                coordinates: [selected.lng, selected.lat],
              },
            },
          ]
        : [],
    });
    if (selected) {
      map.easeTo({
        center: [selected.lng, selected.lat],
        zoom: Math.max(map.getZoom(), 15),
      });
    }
  }, [map, selected]);

  if (failed) {
    return (
      <p role="alert" className="p-6 text-muted">
        This browser cannot draw the map. The company list still works.
      </p>
    );
  }
  return (
    <div
      ref={container}
      role="region"
      aria-label="Map of businesses. The same businesses are in the company list."
      className="size-full"
    />
  );
}

/** A whole country, or on a phone the part of it with most of the businesses. */
const viewOf = (
  country: Country,
  { clientWidth }: HTMLElement,
): [number, number, number, number] => [
  ...COUNTRIES[country][clientWidth < 600 ? "phoneView" : "view"],
];

function edges(bounds: LngLatBounds): Bounds {
  return {
    west: bounds.getWest(),
    south: bounds.getSouth(),
    east: bounds.getEast(),
    north: bounds.getNorth(),
  };
}

function addLayers(view: MapView) {
  const empty = { type: "FeatureCollection" as const, features: [] };
  for (const kind of PIN_KEYS)
    addPin(view, kind, PINS[kind].color, PIN_PATHS[kind]);
  addPin(view, "high", HIGH);
  addPin(view, "picked", HIGH, PIN_PATHS.picked);
  view.addSource("companies", {
    type: "geojson",
    data: empty,
    cluster: true,
    clusterRadius: 44,
    clusterMaxZoom: 14,
    // The most urgent thing inside, for the ring around a group.
    clusterProperties: { urgent: ["max", ["get", "urgent"]] },
  });
  view.addSource("selected", { type: "geojson", data: empty });
  view.addLayer({
    id: "clusters",
    type: "circle",
    source: "companies",
    filter: ["has", "point_count"],
    paint: {
      "circle-color": CLUSTER,
      "circle-opacity": 0.9,
      "circle-stroke-color": [
        "match",
        ["get", "urgent"],
        3,
        DUE,
        2,
        PINS.replied.color,
        PINS.emailed.color,
      ],
      "circle-stroke-width": ["case", [">", ["get", "urgent"], 0], 4, 0],
      "circle-radius": [
        "step",
        ["get", "point_count"],
        14,
        25,
        17,
        250,
        21,
        2500,
        26,
      ],
    },
  });
  view.addLayer({
    id: "cluster-counts",
    type: "symbol",
    source: "companies",
    filter: ["has", "point_count"],
    layout: {
      "text-field": ["get", "point_count_abbreviated"],
      "text-font": ["Noto Sans Bold"],
      "text-size": 12,
      "text-allow-overlap": true,
    },
    paint: { "text-color": "#ffffff" },
  });
  view.addLayer({
    id: "due",
    type: "circle",
    source: "companies",
    filter: [
      "all",
      ["!", ["has", "point_count"]],
      ["==", ["get", "urgent"], 3],
    ],
    paint: { "circle-color": DUE, "circle-radius": 15 },
  });
  view.addLayer({
    id: "pins",
    type: "symbol",
    source: "companies",
    filter: ["!", ["has", "point_count"]],
    layout: {
      "icon-image": ["get", "image"],
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
      // The ones we are working on lie on top.
      "symbol-sort-key": ["get", "urgent"],
    },
  });
  view.addLayer({
    id: "selected",
    type: "circle",
    source: "selected",
    paint: {
      "circle-color": "rgba(0,0,0,0)",
      "circle-radius": 17,
      "circle-stroke-color": INK,
      "circle-stroke-width": 3,
    },
  });
}

/** A disc with a white edge, and an icon on it when there is something to say. */
function addPin(view: MapView, name: string, color: string, icon?: string) {
  const [size, ratio] = [icon ? 26 : 18, 2];
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size * ratio;
  const pen = canvas.getContext("2d")!;
  pen.scale(ratio, ratio);
  pen.beginPath();
  pen.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
  pen.fillStyle = color;
  pen.fill();
  pen.lineWidth = 2;
  pen.strokeStyle = "#ffffff";
  pen.stroke();
  if (icon) {
    // The drawings are 24 by 24; this one is 13.
    pen.translate((size - 13) / 2, (size - 13) / 2);
    pen.scale(13 / 24, 13 / 24);
    pen.lineWidth = 2.8;
    pen.lineCap = pen.lineJoin = "round";
    pen.stroke(new Path2D(icon));
  }
  view.addImage(name, pen.getImageData(0, 0, canvas.width, canvas.height), {
    pixelRatio: ratio,
  });
}
