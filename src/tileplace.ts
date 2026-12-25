// Works out a stop's name from the map tiles. Nominatim allows one request per second for all
// visitors together, so this steps in when it is busy. It takes the nearest label rather than
// the real boundary, and the tiles don't say which country a place is in.
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { TILES } from "./mapstyle";
import type { Lang } from "./types";

export interface Label { kind: string; name: string; metres: number }

/** How far a place of each kind usually reaches, in metres. */
const REACH: Record<string, number> = { city: 8000, town: 4000, village: 1500 };

export function nameFrom(around: Label[], close: Label[]): string {
  const share = (l: Label) => l.metres / REACH[l.kind];
  const best = around.filter((l) => l.kind in REACH && share(l) <= 3).sort((a, b) => share(a) - share(b))[0];
  if (!best) return "";
  if (best.kind !== "city") return best.name;
  const parts = close.filter((l) => l.metres <= 1000 && !/\d/.test(l.name)).sort((a, b) => a.metres - b.metres);
  const part = parts.find((l) => l.kind === "suburb" || l.kind === "quarter") ?? parts.find((l) => l.kind === "neighbourhood");
  return part && part.name !== best.name ? `${part.name}, ${best.name}` : best.name;
}

let template: Promise<string> | undefined;
function tileUrl() {
  template ??= fetch(TILES).then(async (r) => {
    if (!r.ok) throw new Error(String(r.status));
    return (await r.json()).tiles[0] as string;
  });
  template.catch(() => (template = undefined));
  return template;
}

async function labels(p: { lat: number; lon: number }, zoom: number, lang: Lang, signal?: AbortSignal): Promise<Label[]> {
  const n = 2 ** zoom;
  const lat = (Math.max(-85, Math.min(85, p.lat)) * Math.PI) / 180;
  const x = ((p.lon + 180) / 360) * n;
  const y = ((1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2) * n;
  const url = (await tileUrl()).replace("{z}", String(zoom)).replace("{x}", String(Math.floor(x) % n)).replace("{y}", String(Math.floor(y)));
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(String(r.status));
  const layer = new VectorTile(new PbfReader(new Uint8Array(await r.arrayBuffer()))).layers.place;
  const metres = (40075016 * Math.cos(lat)) / n;
  return Array.from({ length: layer?.length ?? 0 }, (_, i) => {
    const f = layer.feature(i);
    const at = f.loadGeometry()[0][0];
    const name = f.properties[`name:${lang}`] ?? f.properties["name:latin"] ?? f.properties.name;
    return { kind: String(f.properties.class), name: String(name ?? ""), metres: Math.hypot(at.x / layer.extent - (x % 1), at.y / layer.extent - (y % 1)) * metres };
  }).filter((l) => l.name);
}

export async function placeFromTiles(p: { lat: number; lon: number }, lang: Lang, signal?: AbortSignal) {
  const [around, close] = await Promise.all([labels(p, 10, lang, signal), labels(p, 14, lang, signal)]);
  return { name: nameFrom(around, close), country: "" };
}
