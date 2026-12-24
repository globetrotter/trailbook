import type { StyleSpecification } from "maplibre-gl";
import type { Lang } from "./types";

export const TILES = "https://tiles.openfreemap.org/planet";
export const CREDIT =
  '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a>, data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

/** OpenStreetMap data in Trailbook's colours, with labels in the album language. */
export function mapStyle(lang: Lang): StyleSpecification {
  const name: any = ["coalesce", ["get", `name:${lang}`], ["get", "name:latin"], ["get", "name"]];
  const src = (layer: string) => ({ source: "osm", "source-layer": layer });
  const text = (size: any, font = "Noto Sans Regular") => ({ "text-field": name, "text-font": [font], "text-size": size, "text-max-width": 8 });
  const halo = { "text-color": "#3b1144", "text-halo-color": "#fff1d6", "text-halo-width": 1.6 };
  const width = (a: number, b: number): any => ["interpolate", ["exponential", 1.5], ["zoom"], 6, a, 18, b];
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: { osm: { type: "vector", url: TILES, attribution: CREDIT } },
    layers: [
      { id: "land", type: "background", paint: { "background-color": "#ffe8bf" } },
      { id: "wood", type: "fill", ...src("landcover"), filter: ["in", ["get", "class"], ["literal", ["wood", "grass", "wetland"]]], paint: { "fill-color": "#c5d68a", "fill-opacity": 0.55 } },
      { id: "ice", type: "fill", ...src("landcover"), filter: ["==", ["get", "class"], "ice"], paint: { "fill-color": "#ffffff", "fill-opacity": 0.8 } },
      { id: "sand", type: "fill", ...src("landcover"), filter: ["==", ["get", "class"], "sand"], paint: { "fill-color": "#ffd27a" } },
      { id: "built", type: "fill", ...src("landuse"), filter: ["==", ["get", "class"], "residential"], paint: { "fill-color": "#ffd9b0", "fill-opacity": 0.6 } },
      { id: "park", type: "fill", ...src("park"), paint: { "fill-color": "#b5cf7c", "fill-opacity": 0.45 } },
      { id: "water", type: "fill", ...src("water"), filter: ["!=", ["get", "brunnel"], "tunnel"], paint: { "fill-color": "#5fb9b4" } },
      { id: "river", type: "line", ...src("waterway"), paint: { "line-color": "#5fb9b4", "line-width": width(0.5, 6) } },
      { id: "building", type: "fill", ...src("building"), minzoom: 14, paint: { "fill-color": "#f9c08d", "fill-opacity": 0.7 } },
      { id: "path", type: "line", ...src("transportation"), minzoom: 14, filter: ["==", ["get", "class"], "path"], paint: { "line-color": "#d77a4a", "line-width": 1, "line-dasharray": [2, 2] } },
      { id: "street", type: "line", ...src("transportation"), minzoom: 11, filter: ["in", ["get", "class"], ["literal", ["minor", "service", "tertiary"]]], paint: { "line-color": "#fffaf0", "line-width": width(0.3, 12) } },
      { id: "road", type: "line", ...src("transportation"), minzoom: 7, filter: ["in", ["get", "class"], ["literal", ["primary", "secondary"]]], paint: { "line-color": "#ffc65c", "line-width": width(0.6, 15) } },
      { id: "motorway", type: "line", ...src("transportation"), minzoom: 5, filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk"]]], paint: { "line-color": "#f08a4b", "line-width": width(0.8, 17) } },
      { id: "rail", type: "line", ...src("transportation"), minzoom: 9, filter: ["==", ["get", "class"], "rail"], paint: { "line-color": "#a5687a", "line-width": 1, "line-dasharray": [4, 3] } },
      { id: "border", type: "line", ...src("boundary"), filter: ["all", ["<=", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]], paint: { "line-color": "#93406a", "line-width": 1.2, "line-dasharray": [4, 2] } },
      { id: "sea-name", type: "symbol", ...src("water_name"), layout: text(13, "Noto Sans Italic") as any, paint: { "text-color": "#0b4f4d", "text-halo-color": "#a6dcd8", "text-halo-width": 1 } },
      { id: "street-name", type: "symbol", ...src("transportation_name"), minzoom: 14, layout: { ...text(12), "symbol-placement": "line" } as any, paint: halo },
      { id: "suburb", type: "symbol", ...src("place"), minzoom: 11, filter: ["in", ["get", "class"], ["literal", ["suburb", "quarter", "neighbourhood", "hamlet"]]], layout: text(12) as any, paint: halo },
      { id: "town", type: "symbol", ...src("place"), minzoom: 7, filter: ["in", ["get", "class"], ["literal", ["town", "village", "island"]]], layout: text(["interpolate", ["linear"], ["zoom"], 7, 11, 14, 17]) as any, paint: halo },
      { id: "city", type: "symbol", ...src("place"), filter: ["==", ["get", "class"], "city"], layout: { ...text(["interpolate", ["linear"], ["zoom"], 4, 12, 12, 22], "Noto Sans Bold"), "symbol-sort-key": ["get", "rank"] } as any, paint: halo },
      { id: "country", type: "symbol", ...src("place"), maxzoom: 7, filter: ["==", ["get", "class"], "country"], layout: text(["interpolate", ["linear"], ["zoom"], 2, 11, 6, 19], "Noto Sans Bold") as any, paint: { ...halo, "text-color": "#93204f" } },
    ],
  };
}
