import { Map as GlMap } from "maplibre-gl";
import { getMedia } from "./db";
import type { Backdrop } from "./map";
import { TILES, mapStyle } from "./mapstyle";
import { PARALLEL, shrink } from "./media";
import type { Album, Photo, Story } from "./types";

export type Quality = "small" | "medium" | "large";
export const PRESETS: Record<Quality, { edge: number; q: number }> = {
  small: { edge: 900, q: 0.62 },
  medium: { edge: 1400, q: 0.72 },
  large: { edge: 2000, q: 0.82 },
};
export interface ExportOptions { quality: Quality; clips: boolean }
const BASE64 = 4 / 3;

let shell: Promise<{ js: string; css: string }> | undefined;
const getShell = () =>
  (shell ??= Promise.all(
    ["js", "css"].map(async (x) => {
      const r = await fetch(`/export/viewer.${x}`, { cache: "no-cache" });
      if (!r.ok) throw new Error("viewer");
      return r.text();
    }),
  ).then(([js, css]) => ({ js, css })).catch((e) => {
    shell = undefined;
    throw e;
  }));

const pixels = (p: Photo, edge: number) => p.w * p.h * Math.min(1, edge / Math.max(p.w, p.h)) ** 2;

/** Compresses a few photos for real and scales up from there. */
export async function estimate(album: Album, o: ExportOptions): Promise<number> {
  const placed = new Set(album.stops.flatMap((s) => s.photoIds));
  const all = album.photos.filter((p) => placed.has(p.id));
  if (!all.length) return 0;
  const { edge, q } = PRESETS[o.quality];
  const n = Math.min(6, all.length);
  let bytes = 0;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const p = all[Math.floor(((i + 0.5) * all.length) / n)];
    const src = await getMedia(p.id, "l");
    if (!src) continue;
    bytes += (await shrink(src, edge, q)).size;
    area += pixels(p, edge);
  }
  const photos = area ? (bytes / area) * all.reduce((a, p) => a + pixels(p, edge), 0) : 0;
  const clips = o.clips ? all.reduce((a, p) => a + (p.clip ?? 0), 0) : 0;
  const { js, css } = await getShell();
  return js.length + css.length + (photos + clips) * BASE64;
}

function base64(blob: Blob): Promise<string> {
  return new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok((r.result as string).slice((r.result as string).indexOf(",") + 1));
    r.onerror = () => fail(r.error);
    r.readAsDataURL(blob);
  });
}

/** A picture of the route's map, so the exported page still has one without internet. */
async function backdrop(story: Story): Promise<Backdrop | undefined> {
  if (!story.stops.length) return undefined;
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;left:-3000px;top:0;width:1200px;height:1500px";
  document.body.append(box);
  let map: GlMap | undefined;
  try {
    if (!(await fetch(TILES)).ok) return undefined;
    const lats = story.stops.map((s) => s.lat);
    const lons = story.stops.map((s) => s.lon);
    map = new GlMap({
      container: box,
      style: mapStyle(story.lang),
      interactive: false,
      attributionControl: false,
      pixelRatio: 1,
      fadeDuration: 0,
      bounds: [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)],
      fitBoundsOptions: { padding: 160, maxZoom: 13 },
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });
    const m = map;
    await new Promise<void>((ok, fail) => {
      m.once("idle", () => ok());
      setTimeout(() => fail(new Error("timeout")), 12_000);
    });
    const b = m.getBounds();
    return { src: m.getCanvas().toDataURL("image/jpeg", 0.8), bounds: [[b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()]] };
  } catch {
    return undefined;
  } finally {
    map?.remove();
    box.remove();
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export async function exportPage(album: Album, story: Story, o: ExportOptions, progress: (n: number, total: number) => void): Promise<Blob> {
  const { js, css } = await getShell();
  const ids = story.stops.flatMap((s) => s.photos.map((p) => p.id));
  const byId = new Map(album.photos.map((p) => [p.id, p]));
  const { edge, q } = PRESETS[o.quality];
  const inside = new Set<string>();
  const parts: Blob[] = new Array(ids.length);
  let done = 0;
  let next = 0;
  const work = async () => {
    while (next < ids.length) {
      const i = next++;
      const p = byId.get(ids[i])!;
      const src = await getMedia(p.id, "l");
      if (!src) throw new Error("missing photo");
      const text = [`<script type="text/plain" id="p-${p.id}" data-type="image/jpeg">`, await base64(await shrink(src, edge, q)), "</script>\n"];
      const clip = o.clips && p.clip ? await getMedia(p.id, "v") : undefined;
      if (clip) {
        inside.add(p.id);
        text.push(`<script type="text/plain" id="v-${p.id}" data-type="${esc(clip.type || "video/mp4")}">`, await base64(clip), "</script>\n");
      }
      // Wrapping each piece in a Blob lets the browser keep it out of memory.
      parts[i] = new Blob(text);
      progress(++done, ids.length);
    }
  };
  const [map] = await Promise.all([backdrop(story), ...Array.from({ length: PARALLEL }, work)]);
  const data: Story = { ...story, stops: story.stops.map((s) => ({ ...s, pending: false, failed: false, own: undefined, photos: s.photos.map((p) => ({ ...p, clip: inside.has(p.id) })) })) };
  const json = JSON.stringify({ story: data, backdrop: map }).replace(/</g, "\\u003c");
  return new Blob(
    [
      `<!DOCTYPE html>\n<html lang="${story.lang}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="generator" content="Trailbook">\n<title>${esc(story.title)}</title>\n<style>${css.replace(/<\/style/gi, "<\\/style")}</style>\n</head>\n<body>\n<main id="page"><h1>${esc(story.title)}</h1></main>\n<script type="application/json" id="story">${json}</script>\n<script>${js.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--")}</script>\n`,
      ...parts,
      "</body>\n</html>\n",
    ],
    { type: "text/html" },
  );
}

export function fileName(title: string) {
  const safe = title.normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `${safe || "Trailbook"}.html`;
}
