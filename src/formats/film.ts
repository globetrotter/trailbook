import { plural, translator } from "../i18n";
import { madeWith } from "../share";
import type { Story, StoryPhoto } from "../types";
import { TEXT, TITLE, drawCredit, drawPhoto, drawPin, drawRoute, fitText, loadFonts, openPhoto } from "./draw";
import { SAFFRON, TOMATO, fill, spread, textOn } from "./look";
import { type Frame, mp4 } from "./mp4";
import { LAND, Painter, type Point, type View, frame, line, on } from "./still";

// The short video: the title, then the route draws itself from stop to stop while photos slide in, then the whole route.
// Every frame is computed, not recorded, so a slow phone makes the same film as a fast computer.

const W = 1080;
const H = 1920;
export const FPS = 30;
const INTRO = 2.6;
const OVERVIEW = 1.4;
const TRAVEL = 1.3;
const SHOW = 1.5;
const OUTRO = 3.4;
const MOST = 12;
/** Where the photo panel begins. Phone apps cover the lowest part of the picture with their buttons. */
const PANEL = 900;
const BAND = 170;
/** Maps are painted a bit larger than the picture, because the camera moves. */
const MARGIN = 1.2;

export interface Scene { stop: number; photos: StoryPhoto[]; /** Seconds: leaving the stop before, arriving, leaving again. */ from: number; here: number; to: number }

/** Chooses stops and photos so that the film stays under a minute. */
export function script(story: Story): { scenes: Scene[]; length: number } {
  const seen = story.stops.map((s, i) => ({ i, photos: s.photos.filter((p) => p.kind === "image").length ? s.photos.filter((p) => p.kind === "image") : s.photos })).filter((s) => s.photos.length);
  // A long trip is cut into equal parts. In each, the stop with the most photos, or with a note, gets the scene.
  const worth = (s: (typeof seen)[number]) => s.photos.length + (story.stops[s.i].note.trim() ? 5 : 0);
  const parts = Math.min(MOST, seen.length);
  const stops = Array.from({ length: parts }, (_, k) =>
    seen.slice(Math.floor((k * seen.length) / parts), Math.floor(((k + 1) * seen.length) / parts)).reduce((a, b) => (worth(b) > worth(a) ? b : a)));
  const each = Math.max(1, Math.min(3, Math.floor((45 / Math.max(1, stops.length) - TRAVEL) / SHOW)));
  let at = INTRO + OVERVIEW;
  const scenes = stops.map((s) => {
    const photos = spread(s.photos, each);
    const from = at;
    const here = from + TRAVEL;
    at = here + Math.max(2, photos.length * SHOW);
    return { stop: s.i, photos, from, here, to: at };
  });
  return { scenes, length: at + OUTRO };
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => ((x = clamp(x)), x * x * (3 - 2 * x));

/** Moves between two views so that a zoom looks like one, instead of sliding sideways first. */
export function between(a: View, b: View, k: number): View {
  const scale = a.scale * (b.scale / a.scale) ** k;
  const m = Math.abs(b.scale / a.scale - 1) < 0.02 ? k : (1 / scale - 1 / a.scale) / (1 / b.scale - 1 / a.scale);
  return { ...a, scale, x: a.x + (b.x - a.x) * m, y: a.y + (b.y - a.y) * m };
}

/** A painted map with soft edges, a bit larger than the view it was made for. */
interface Still { view: View; picture: HTMLCanvasElement }
async function paintStill(painter: Painter, v: View): Promise<Still | undefined> {
  // Painted for a screen half as wide, so the names are readable on a phone.
  const view = { ...v, w: (v.w * MARGIN) / 2, h: (v.h * MARGIN) / 2, scale: v.scale / 2 };
  const picture = await painter.paint(view, 2);
  if (!picture) return undefined;
  const g = picture.getContext("2d")!;
  g.globalCompositeOperation = "destination-in";
  for (const [w, h, edge] of [[picture.width, 0, 0.08], [0, picture.height, 0.08]] as const) {
    const fade = g.createLinearGradient(0, 0, w, h);
    fade.addColorStop(0, "#0000");
    fade.addColorStop(edge, "#000");
    fade.addColorStop(1 - edge, "#000");
    fade.addColorStop(1, "#0000");
    g.fillStyle = fade;
    g.fillRect(0, 0, picture.width, picture.height);
  }
  return { view: { ...v, w: v.w * MARGIN, h: v.h * MARGIN }, picture };
}
function drawStill(g: CanvasRenderingContext2D, s: Still, cam: View, alpha: number) {
  const k = cam.scale / s.view.scale;
  const at = on(cam, s.view);
  g.globalAlpha = alpha;
  g.drawImage(s.picture, at.x - (s.view.w * k) / 2, at.y - (s.view.h * k) / 2, s.view.w * k, s.view.h * k);
  g.globalAlpha = 1;
}

interface Kind { codec: string; w: number; h: number }
/** H.264 plays everywhere. VP9 is the way out for browsers that can't write it. */
async function pickCodec(): Promise<Kind | undefined> {
  if (typeof VideoEncoder === "undefined") return undefined;
  const sizes = [[W, H], [720, 1280]];
  for (const list of [["avc1.640028", "avc1.4d0028", "avc1.42e028"], ["vp09.00.40.08"]])
    for (const [w, h] of sizes)
      for (const codec of list)
        if ((await VideoEncoder.isConfigSupported(settings({ codec, w, h })).catch(() => undefined))?.supported) return { codec, w, h };
  return undefined;
}
const settings = ({ codec, w, h }: Kind): VideoEncoderConfig => ({ codec, width: w, height: h, framerate: FPS, bitrate: w === W ? 8e6 : 4e6, ...(codec.startsWith("avc1") ? { avc: { format: "avc" } } : {}) });

export async function makeFilm(story: Story, progress: (n: number, total: number) => void, signal?: AbortSignal): Promise<{ blob: Blob; common: boolean }> {
  const kind = await pickCodec();
  if (!kind) throw new Error("noFilm");
  const t = translator(story.lang);
  const { scenes, length } = script(story);
  const total = Math.round(length * FPS);
  const facts = [story.dates, plural(t, "stops1", "stopsN", story.stops.length), plural(t, "photos1", "photosN", story.stops.reduce((a, s) => a + s.photos.length, 0))].filter(Boolean);
  await loadFonts(story.title + facts.join("") + story.stops.map((s) => s.name + s.dates).join(""));

  const c = document.createElement("canvas");
  c.width = kind.w;
  c.height = kind.h;
  const g = c.getContext("2d", { alpha: false })!;
  g.scale(kind.w / W, kind.h / H);

  // ----- Camera -----
  const pts = line(story.stops);
  const wide = frame(pts, W, H, { top: 330, right: 150, bottom: 640, left: 110 }, 13, MARGIN);
  const views = scenes.map((s, k) => {
    const before = k ? scenes[k - 1].stop : s.stop + 1 < pts.length ? s.stop + 1 : s.stop;
    const [a, b] = [Math.min(before, s.stop), Math.max(before, s.stop)];
    return frame(pts.slice(a, b + 1), W, H, { top: 230, right: 170, bottom: H - PANEL + 90, left: 130 }, 14, MARGIN);
  });
  const painter = new Painter(story.lang);
  const stills = new Map<number, Promise<Still | undefined>>();
  // The painter has one map, so pictures are made one after the other.
  let last: Promise<unknown> = Promise.resolve();
  const still = (k: number) => {
    let s = stills.get(k);
    if (!s) {
      s = last.then(() => (signal?.aborted ? undefined : paintStill(painter, k < 0 ? wide : views[k])));
      last = s;
      stills.set(k, s);
    }
    return s;
  };

  const loaded = new Map<string, Promise<ImageBitmap>>();
  const photo = (p: StoryPhoto) => {
    let img = loaded.get(p.id);
    if (!img) loaded.set(p.id, (img = openPhoto(p)));
    return img;
  };
  const drop = (keep: StoryPhoto[]) => {
    for (const [id, img] of loaded)
      if (!keep.some((p) => p.id === id)) {
        loaded.delete(id);
        void img.then((x) => x.close(), () => {});
      }
  };
  const cover = scenes.length ? spread(scenes.flatMap((s) => s.photos), 3)[0] : undefined;

  // ----- Pictures of one moment -----
  /** The route up to a point between two stops, counted in stops. */
  const route = (cam: View, upTo: number) => {
    const path = pts.map((p) => on(cam, p));
    const n = Math.floor(upTo);
    const part = path.slice(0, n + 1);
    if (n < path.length - 1 && upTo > n) {
      const [a, b] = [path[n], path[n + 1]];
      part.push({ x: a.x + (b.x - a.x) * (upTo - n), y: a.y + (b.y - a.y) * (upTo - n) });
    }
    drawRoute(g, part, 2.2);
    return { path, tip: part.at(-1) as Point | undefined };
  };
  const pins = (path: Point[], n: number, big?: number) => {
    const r = path.length > 40 ? 18 : path.length > 20 ? 24 : 30;
    for (let i = Math.min(n, path.length - 1); i >= 0; i--) if (i !== big) drawPin(g, path[i], i, r);
    if (big !== undefined) drawPin(g, path[big], big, 44);
  };
  let anyMap = false;
  const map = async (cam: View, k: number, mix: number) => {
    g.fillStyle = LAND;
    g.fillRect(0, 0, W, H);
    // The picture of the whole route lies below the closer ones and fills what they don't cover.
    const list: [number, number][] = [[-1, 1], ...(k > 0 && mix < 1 ? [[k - 1, 1] as [number, number]] : []), ...(k >= 0 && mix > 0 ? [[k, mix] as [number, number]] : [])];
    for (const [i, alpha] of list) {
      if (i >= scenes.length) continue;
      const s = await still(i);
      if (!s) continue;
      anyMap = true;
      drawStill(g, s, cam, alpha);
    }
  };
  const words = (text: string, x: number, y: number, font: string) => {
    g.font = font;
    g.fillText(text, x, y);
  };
  const titleBand = (top: number, h: number, more: string[]) => {
    g.fillStyle = TOMATO;
    g.fillRect(0, top, W, h);
    g.fillStyle = "#fff";
    const title = fitText(g, story.title, (s) => `${s}px ${TITLE}`, 116, 56, W - 180, 3);
    let y = top + 60 + title.size * 0.9;
    for (const l of title.lines) {
      words(l, 90, y, `${title.size}px ${TITLE}`);
      y += title.size * 1.1;
    }
    y += 50 - title.size * 0.6 + 24;
    for (const l of more) {
      const s = fitText(g, l, (n) => `800 ${n}px ${TEXT}`, 42, 26, W - 180, 1);
      words(s.lines[0], 90, y, `800 ${s.size}px ${TEXT}`);
      y += 58;
    }
  };

  const panel = async (s: Scene, time: number, up: number) => {
    const top = H - (H - PANEL) * up;
    const box = { x: 0, y: top + BAND, w: W, h: H - PANEL - BAND };
    const each = (s.to - s.here) / s.photos.length;
    const n = Math.max(0, Math.min(s.photos.length - 1, Math.floor((time - s.here) / each)));
    const age = time - s.here - n * each;
    const slide = n ? ease(age / 0.35) : 1;
    const zoom = (a: number) => 1 + 0.05 * clamp(a / (each + 0.4));
    if (slide < 1) drawPhoto(g, await photo(s.photos[n - 1]), { ...box, x: -W * slide }, zoom(age + each));
    drawPhoto(g, await photo(s.photos[n]), { ...box, x: W * (1 - slide) }, zoom(age));
    const stop = story.stops[s.stop];
    g.fillStyle = fill(s.stop);
    g.fillRect(0, top, W, BAND);
    g.fillStyle = textOn(s.stop);
    const num = String(s.stop + 1);
    words(num, 60, top + 122, `108px ${TITLE}`);
    const x = 60 + g.measureText(num).width + 34;
    const name = fitText(g, stop.name, (z) => `${z}px ${TITLE}`, 58, 36, W - x - 50, 1);
    words(name.lines[0], x, top + 84, `${name.size}px ${TITLE}`);
    const when = fitText(g, [stop.country, stop.dates].filter(Boolean).join(" · "), (z) => `800 ${z}px ${TEXT}`, 32, 22, W - x - 50, 1);
    words(when.lines[0], x, top + 134, `800 ${when.size}px ${TEXT}`);
  };

  const draw = async (time: number) => {
    const end = scenes.at(-1)?.to ?? INTRO + OVERVIEW;
    if (time < INTRO && cover) {
      const top = 1060;
      drawPhoto(g, await photo(cover), { x: 0, y: 0, w: W, h: top }, 1.08 - 0.08 * (time / INTRO));
      titleBand(top, H - top, facts);
      return;
    }
    if (time >= end) {
      const k = ease((time - end) / 1.2);
      const cam = views.length ? between(views.at(-1)!, wide, k) : wide;
      await map(cam, scenes.length, 0);
      if (k < 1 && scenes.length) {
        const s = await still(scenes.length - 1);
        if (s) drawStill(g, s, cam, 1 - k);
      }
      const { path } = route(cam, pts.length - 1);
      pins(path, pts.length - 1);
      if (anyMap) drawCredit(g, 0, 60, 22, "left");
      const lastScene = scenes.at(-1);
      if (lastScene && time < end + 0.4) await panel(lastScene, lastScene.to - 0.001, 1 - ease((time - end) / 0.4));
      const up = ease((time - end - 0.8) / 0.5);
      if (up) titleBand(H - 560 * up, 560, [facts[0] ?? "", madeWith(t)].filter(Boolean));
      return;
    }
    const k = scenes.findIndex((s) => time < s.to);
    const s = scenes[k];
    const prev = scenes[k - 1];
    const move = s ? ease((time - s.from) / TRAVEL) : 0;
    const cam = s ? between(prev ? views[k - 1] : wide, views[k], move) : wide;
    await map(cam, s ? k : -1, clamp((move - 0.25) / 0.5));
    const start = prev ? prev.stop : 0;
    const upTo = s ? start + (s.stop - start) * move : 0;
    const { path, tip } = route(cam, upTo);
    const arrived = move >= 1;
    // Before setting off, all stops are shown once, so the way ahead is clear.
    if (!prev && time < (s?.from ?? 0)) pins(path, pts.length - 1);
    else pins(path, Math.floor(upTo + 1e-6), arrived ? s.stop : undefined);
    if (tip && !arrived && prev) {
      g.beginPath();
      g.arc(tip.x, tip.y, 20, 0, 7);
      g.fillStyle = SAFFRON;
      g.fill();
      g.lineWidth = 6;
      g.strokeStyle = "#2f0d36";
      g.stroke();
    }
    if (anyMap) drawCredit(g, 0, 60, 22, "left");
    if (prev && time < s.from + 0.4) await panel(prev, prev.to - 0.001, 1 - ease((time - s.from) / 0.4));
    if (s && time > s.here - 0.4) await panel(s, Math.max(time, s.here), ease((time - s.here + 0.4) / 0.4));
  };

  // ----- Encoding -----
  const frames: Frame[] = [];
  let config: VideoDecoderConfig | undefined;
  let broken: Error | undefined;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      config = meta?.decoderConfig ?? config;
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      frames.push({ data, key: chunk.type === "key", at: Math.round((chunk.timestamp * FPS) / 1e6) });
    },
    error: (e) => (broken = e),
  });
  try {
    encoder.configure(settings(kind));
    for (let i = 0; i < total; i++) {
      signal?.throwIfAborted();
      if (broken) throw broken;
      const time = i / FPS;
      const k = scenes.findIndex((s) => time < s.to);
      if (i % FPS === 0 && k >= 0) {
        // Get the next stop ready, and let go of what has been shown.
        drop([...(time < INTRO && cover ? [cover] : []), ...scenes.slice(Math.max(0, k - 1), k + 2).flatMap((s) => s.photos)]);
        for (const p of scenes[k].photos) photo(p).catch(() => {});
        for (const old of stills.keys()) if (old >= 0 && old < k - 1) stills.delete(old);
        if (k + 1 < scenes.length) void still(k + 1).catch(() => {});
      }
      await draw(time);
      const f = new VideoFrame(c, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      encoder.encode(f, { keyFrame: i % (2 * FPS) === 0 });
      f.close();
      progress(i + 1, total);
      // Wait for a slow encoder, and let the page breathe.
      while (encoder.encodeQueueSize > 6 && !broken) await new Promise((r) => setTimeout(r, 4));
      if (i % 5 === 0) await new Promise((r) => setTimeout(r));
    }
    await encoder.flush();
    if (broken) throw broken;
  } finally {
    if (encoder.state !== "closed") encoder.close();
    drop([]);
    void last.catch(() => {}).then(() => painter.close());
  }
  const setup = config?.description;
  const bytes = setup && (ArrayBuffer.isView(setup) ? new Uint8Array(setup.buffer, setup.byteOffset, setup.byteLength).slice() : new Uint8Array(setup as ArrayBuffer));
  const common = kind.codec.startsWith("avc1");
  if (common && !bytes) throw new Error("film");
  return { blob: mp4({ w: kind.w, h: kind.h, fps: FPS, codec: common ? (config?.codec ?? kind.codec) : kind.codec, setup: bytes as Uint8Array<ArrayBuffer> | undefined, colour: config?.colorSpace }, frames), common };
}
