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
import type { Company } from "@/lib/company";

setWorkerUrl("/map/maplibre-gl-worker.mjs");

// The map draws on a canvas, which cannot read the design tokens.
const ACCENT = "#00806b";
const INK = "#13221f";
const SAVED = "#c26a00";

export type Bounds = {
  west: number;
  south: number;
  east: number;
  north: number;
};

export default function BusinessMap({
  companies,
  saved,
  selected,
  onPick,
  onMove,
}: {
  companies: Company[];
  saved: ReadonlySet<string>;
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

  useEffect(() => {
    let view: MapView;
    try {
      view = new MapView({
        container: container.current!,
        style: "https://tiles.openfreemap.org/styles/positron",
        center: [-79.66, 43.605],
        zoom: 10.8,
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
    map?.getSource<GeoJSONSource>("companies")?.setData({
      type: "FeatureCollection",
      features: companies.map(({ id, lng, lat }) => ({
        type: "Feature",
        properties: { id, saved: saved.has(id) },
        geometry: { type: "Point", coordinates: [lng, lat] },
      })),
    });
  }, [map, companies, saved]);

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
        zoom: Math.max(map.getZoom(), 14),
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
  view.addSource("companies", {
    type: "geojson",
    data: empty,
    cluster: true,
    clusterRadius: 44,
    clusterMaxZoom: 13,
  });
  view.addSource("selected", { type: "geojson", data: empty });
  view.addLayer({
    id: "clusters",
    type: "circle",
    source: "companies",
    filter: ["has", "point_count"],
    paint: {
      "circle-color": ACCENT,
      "circle-opacity": 0.88,
      "circle-radius": [
        "step",
        ["get", "point_count"],
        14,
        25,
        18,
        150,
        24,
        750,
        30,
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
    id: "pins",
    type: "circle",
    source: "companies",
    filter: ["!", ["has", "point_count"]],
    paint: {
      "circle-color": ["case", ["get", "saved"], SAVED, ACCENT],
      "circle-radius": ["case", ["get", "saved"], 9, 7],
      "circle-stroke-color": "#ffffff",
      "circle-stroke-width": 2,
    },
  });
  view.addLayer({
    id: "selected",
    type: "circle",
    source: "selected",
    paint: {
      "circle-color": "rgba(0,0,0,0)",
      "circle-radius": 14,
      "circle-stroke-color": INK,
      "circle-stroke-width": 3,
    },
  });
}
