import { getMedia } from "./db";
import { plural, translator } from "./i18n";
import type { Backdrop } from "./map";
import { stopColour } from "./story";
import { CREDIT_TEXT, Painter, type Point, degrees, frame, line, on } from "./formats/still";
import { PARALLEL, shrink } from "./media";
import { siteAddress } from "./share";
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
async function backdrop(story: Story): Promise<(Backdrop & { pins: Point[]; w: number; h: number }) | undefined> {
  if (!story.stops.length) return undefined;
  const v = frame(line(story.stops), 1200, 1500, { top: 160, right: 160, bottom: 160, left: 160 }, 13);
  const painter = new Painter(story.lang);
  const c = await painter.paint(v, 1).finally(() => painter.close());
  if (!c) return undefined;
  const [nw, se] = [-1, 1].map((k) => degrees({ x: v.x + (k * v.w) / 2 / v.scale, y: v.y + (k * v.h) / 2 / v.scale }));
  return { src: c.toDataURL("image/jpeg", 0.8), bounds: [[se.lat, nw.lon], [nw.lat, se.lon]], pins: line(story.stops).map((p) => on(v, p)), w: v.w, h: v.h };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** Read by browsers without scripts only. For all others it is plain text, which costs next to nothing. */
const plain = (html: string, id = "") => `<noscript${id && ` id="${id}"`}>${html}</noscript>\n`;

type Drawn = NonNullable<Awaited<ReturnType<typeof backdrop>>>;
function plainMap(m: Drawn) {
  const pins = m.pins.map((p, i) => `<g class="${stopColour(i)}"><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="42"/><text x="${p.x.toFixed(1)}" y="${(p.y + 16).toFixed(1)}">${i + 1}</text></g>`).reverse();
  const path = m.pins.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  return `<img src="${m.src}" alt=""><svg viewBox="0 0 ${m.w} ${m.h}" aria-hidden="true"><polyline points="${path}"/><polyline class="dots" points="${path}"/>${pins.join("")}</svg><p>${CREDIT_TEXT}</p>`;
}

export async function exportPage(album: Album, story: Story, o: ExportOptions, progress: (n: number, total: number) => void): Promise<Blob> {
  const { js, css } = await getShell();
  const t = translator(story.lang);
  const shots = story.stops.flatMap((s) => s.photos.map((p) => ({ ...p, alt: `${s.name} ${p.when}` })));
  const byId = new Map(album.photos.map((p) => [p.id, p]));
  const { edge, q } = PRESETS[o.quality];
  const inside = new Set<string>();
  const parts = new Map<string, Blob>();
  let done = 0;
  let next = 0;
  const work = async () => {
    while (next < shots.length) {
      const shot = shots[next++];
      const p = byId.get(shot.id)!;
      const src = await getMedia(p.id, "l");
      if (!src) throw new Error("missing photo");
      // The viewer takes the picture out of this text. Without scripts, the same text is the picture.
      const text = [`<noscript id="p-${p.id}"><figure><img src="data:image/jpeg;base64,`, await base64(await shrink(src, edge, q)), `" width="${p.w}" height="${p.h}" alt="${esc(shot.alt)}">${p.kind === "video" ? `<p>${esc(t("plainClip"))}</p>` : ""}</figure></noscript>\n`];
      const clip = o.clips && p.clip ? await getMedia(p.id, "v") : undefined;
      if (clip) {
        inside.add(p.id);
        text.push(`<script type="text/plain" id="v-${p.id}" data-type="${esc(clip.type || "video/mp4")}">`, await base64(clip), "</script>\n");
      }
      // Wrapping each piece in a Blob lets the browser keep it out of memory.
      parts.set(p.id, new Blob(text));
      progress(++done, shots.length);
    }
  };
  const [map] = await Promise.all([backdrop(story), ...Array.from({ length: PARALLEL }, work)]);
  const data: Story = { ...story, stops: story.stops.map((s) => ({ ...s, pending: false, failed: false, own: undefined, photos: s.photos.map((p) => ({ ...p, clip: inside.has(p.id) })) })) };
  const json = JSON.stringify({ story: data, bounds: map?.bounds, home: siteAddress() }).replace(/</g, "\\u003c");
  const facts = [story.dates, plural(t, "stops1", "stopsN", story.stops.length), plural(t, "photos1", "photosN", shots.length)].filter(Boolean);

  // iPhones preview a received file without running its script, so the story is also there as a plain page.
  const stops = story.stops.flatMap((s, i) => [
    `<section class="stop ${stopColour(i)}">\n`,
    plain(`<div class="stop-head"><span class="num" aria-hidden="true">${i + 1}</span><div><h2 class="name">${esc(s.name)}</h2><p class="when">${esc([s.country, s.dates].filter(Boolean).join(" · "))}</p></div></div>${s.note.trim() ? `<p class="note">${esc(s.note)}</p>` : ""}`),
    `<div class="plain-photos">\n`,
    ...s.photos.map((p) => parts.get(p.id)!),
    "</div>\n",
    s.highlights.length
      ? plain(`<div class="nearby"><h3 class="nearby-title">${esc(t("nearby"))}</h3>${s.highlights.map((x) => `<div class="highlight"><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p>${/^https:\/\//.test(x.url) ? `<p class="hl-foot"><a href="${esc(x.url)}">${esc(t("readMore"))}</a></p>` : ""}</div>`).join("")}</div>`)
      : "",
    "</section>\n",
  ]);
  return new Blob(
    [
      `<!DOCTYPE html>\n<html lang="${story.lang}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="generator" content="Trailbook">\n<title>${esc(story.title)}</title>\n<script>document.documentElement.className = "js"</script>\n<style>${css.replace(/<\/style/gi, "<\\/style")}</style>\n</head>\n<body>\n<main id="page"></main>\n<div id="plain">\n`,
      plain(`<header class="cover n0"><div class="cover-text"><h1 class="title">${esc(story.title)}</h1><p class="facts">${esc(facts.join(" · "))}</p></div></header><p class="plain-note">${esc(t("plainNote"))}</p>`),
      map ? `<div class="plain-map">${plain(plainMap(map), "backdrop")}</div>\n` : "",
      `<script type="application/json" id="story">${json}</script>\n<script>${js.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--")}</script>\n`,
      ...stops,
      plain(madeWith(story)),
      "</div>\n</body>\n</html>\n",
    ],
    { type: "text/html" },
  );
}

function madeWith(story: Story) {
  const t = translator(story.lang);
  return `<footer class="made"><p>${esc(t("made"))}</p><a href="${esc(siteAddress())}">${esc(t("makeOwn"))}</a></footer>`;
}

export function fileName(title: string, ending = "html") {
  const safe = title.normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `${safe || "Trailbook"}.${ending}`;
}
