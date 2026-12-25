import { dropMedia, getMedia, putMedia, saveAlbum } from "../db";
import { type Album, type Highlight, LANGS, type Lang, type Look, type OwnQuiz, type Photo, type Stop } from "../types";
import { uid } from "../uid";
import { ZipWriter, readZip } from "./zip";

// The Trailbook file: a ZIP with album.json and the pictures, to keep an album or go on with it elsewhere.

const VERSION = 1;
const CLIPS = ["video/mp4", "video/webm", "video/quicktime", "video/x-m4v"];
const MOST = 20_000;

export async function packAlbum(album: Album, progress: (n: number, total: number) => void, signal?: AbortSignal): Promise<Blob> {
  const zip = new ZipWriter();
  const clips: Record<string, string> = {};
  let n = 0;
  for (const p of album.photos) {
    signal?.throwIfAborted();
    const [small, large, clip] = await Promise.all((["s", "l", "v"] as const).map((x) => getMedia(p.id, x)));
    if (!small || !large) throw new Error("missing photo");
    await zip.add(`photos/${p.id}.jpg`, large);
    await zip.add(`small/${p.id}.jpg`, small);
    if (clip) {
      clips[p.id] = clip.type;
      await zip.add(`clips/${p.id}`, clip);
    }
    progress(++n, album.photos.length);
  }
  await zip.add("album.json", new Blob([JSON.stringify({ format: "trailbook", version: VERSION, album, clips })]));
  return zip.finish("application/octet-stream");
}

type Raw = Record<string, any>;
const isObject = (x: unknown): x is Raw => !!x && typeof x === "object" && !Array.isArray(x);
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x.slice(0, MOST) : []);
const text = (x: unknown, max = 20_000) => (typeof x === "string" ? x.slice(0, max) : "");
const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : undefined);
const within = (x: unknown, most: number) => {
  const n = num(x);
  return n !== undefined && Math.abs(n) <= most ? n : undefined;
};
const time = (x: unknown) => within(x, 8.6e15);

/**
 * Takes over only what an album may contain. The file may come from someone else,
 * so nothing in it is trusted, and every photo and stop gets a new id.
 */
export function cleanAlbum(raw: unknown): { album: Album; from: Map<string, string> } {
  if (!isObject(raw) || !LANGS.includes(raw.lang)) throw new Error("badAlbum");
  const highlights = (x: unknown): Highlight[] =>
    list(x).filter(isObject).slice(0, 20).map((h) => ({ title: text(h.title, 500), text: text(h.text), url: /^https:\/\//.test(text(h.url, 2000)) ? text(h.url, 2000) : "" }));
  const perLang = <R>(x: unknown, make: (v: unknown) => R | undefined): Partial<Record<Lang, R>> =>
    Object.fromEntries(LANGS.flatMap((l) => {
      const v = isObject(x) && Object.hasOwn(x, l) ? make(x[l]) : undefined;
      return v === undefined ? [] : [[l, v]];
    }));
  const quiz = (x: unknown): OwnQuiz | undefined =>
    x === "off" ? "off" : isObject(x) ? { ask: text(x.ask, 500), right: text(x.right, 500), wrong: list(x.wrong).slice(0, 2).map((w) => text(w, 500)) } : undefined;

  const from = new Map<string, string>();
  const ids = new Map<string, string>();
  const photos: Photo[] = [];
  for (const p of list(raw.photos)) {
    if (!isObject(p) || !/^[\w-]{1,64}$/.test(text(p.id)) || ids.has(p.id)) continue;
    const [w, h, lat, lon] = [num(p.w), num(p.h), within(p.lat, 90), within(p.lon, 180)];
    if (!w || !h || w < 1 || h < 1 || w > 1e5 || h > 1e5) continue;
    const id = uid();
    ids.set(p.id, id);
    from.set(id, p.id);
    photos.push({
      id, kind: p.kind === "video" ? "video" : "image", name: text(p.name, 500), size: num(p.size) ?? 0, w, h,
      t: time(p.t), off: within(p.off, 1440), utc: time(p.utc),
      ...(lat !== undefined && lon !== undefined ? { lat, lon } : {}),
      guessed: p.guessed === true || undefined, manual: p.manual === true || undefined, clip: num(p.clip),
    });
  }
  const placed = new Set(photos.filter((p) => p.lat !== undefined).map((p) => p.id));
  const stops: Stop[] = list(raw.stops).filter(isObject).flatMap((s) => {
    const photoIds = list(s.photoIds).flatMap((x) => {
      const id = ids.get(x as string);
      // A photo belongs to one stop only.
      return id && placed.delete(id) ? [id] : [];
    });
    const [lat, lon, a, b] = [within(s.lat, 90), within(s.lon, 180), time(s.from), time(s.to)];
    if (!photoIds.length || lat === undefined || lon === undefined || a === undefined || b === undefined) return [];
    return [{
      id: uid(), photoIds, lat, lon, from: Math.min(a, b), to: Math.max(a, b),
      name: text(s.name, 500) || undefined, note: text(s.note, 100_000),
      look: perLang<Look>(s.look, (x) => (isObject(x) ? { name: text(x.name, 500), country: text(x.country, 200), highlights: Array.isArray(x.highlights) ? highlights(x.highlights) : undefined, lat: within(x.lat, 90) ?? lat, lon: within(x.lon, 180) ?? lon } : undefined)),
      edited: perLang(s.edited, (x) => (Array.isArray(x) ? highlights(x) : undefined)),
      quiz: quiz(s.quiz), quizTurn: num(s.quizTurn) === undefined ? undefined : Math.max(0, Math.floor(num(s.quizTurn)!)),
    }];
  });
  return {
    album: { id: uid(), title: text(raw.title, 1000), lang: raw.lang, radius: [0, 400, 1500, 15000].includes(raw.radius) ? raw.radius : 0, photos, stops, updated: Date.now(), demo: raw.demo === true || undefined },
    from,
  };
}

/** Puts the album into this browser as a new one, so an album that is already here stays as it is. */
export async function unpackAlbum(file: Blob, progress: (n: number, total: number) => void): Promise<Album> {
  const files = await readZip(file);
  const index = files.get("album.json");
  if (!index || index.size > 100e6) throw new Error("badAlbum");
  let raw: Raw;
  try {
    raw = JSON.parse(await index.text());
  } catch {
    throw new Error("badAlbum");
  }
  if (!isObject(raw) || raw.format !== "trailbook") throw new Error("badAlbum");
  if ((num(raw.version) ?? 0) > VERSION) throw new Error("newAlbum");
  const { album, from } = cleanAlbum(raw.album);
  // Copied out of the file, so the album doesn't depend on it afterwards.
  const picture = async (b?: Blob) => {
    const bytes = b && new Uint8Array(await b.arrayBuffer());
    if (!bytes || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error("badAlbum");
    return new Blob([bytes], { type: "image/jpeg" });
  };
  const done: string[] = [];
  try {
    for (const p of album.photos) {
      const old = from.get(p.id)!;
      const clip = p.kind === "video" ? files.get(`clips/${old}`) : undefined;
      const said = isObject(raw.clips) ? raw.clips[old] : undefined;
      const type = CLIPS.includes(said) ? said : "video/mp4";
      p.clip = clip?.size;
      const [l, s] = await Promise.all([picture(files.get(`photos/${old}.jpg`)), picture(files.get(`small/${old}.jpg`))]);
      done.push(p.id);
      try {
        await putMedia(p.id, { l, s, v: clip && new Blob([await clip.arrayBuffer()], { type }) });
      } catch {
        throw new Error("full");
      }
      progress(done.length, album.photos.length);
    }
    await saveAlbum(album).catch(() => {
      throw new Error("full");
    });
  } catch (e) {
    await dropMedia(done).catch(() => {});
    throw e;
  }
  return album;
}
