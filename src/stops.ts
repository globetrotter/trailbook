import type { Photo, Stop } from "./types";
import { uid } from "./uid";

export function distance(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const r = Math.PI / 180;
  const x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(x)));
}

/** The trip's usual UTC offset, for files that don't state their own. */
export function usualOffset(photos: Photo[]) {
  const all = photos.flatMap((p) => (p.off === undefined ? [] : [p.off])).sort((a, b) => a - b);
  if (all.length) return all[all.length >> 1];
  const known = photos.find((p) => p.t !== undefined || p.utc !== undefined);
  return known ? -new Date((known.t ?? known.utc)!).getTimezoneOffset() : 0;
}
export const instant = (p: Photo, off: number) => p.utc ?? (p.t ?? 0) - (p.off ?? off) * 60000;
/** Clock time where the photo was taken, as if it were UTC. */
export const clock = (p: Photo, off: number) => p.t ?? (p.utc ?? 0) + off * 60000;

const SIZES = [400, 1500, 6000, 25000];
const TARGET = 40;

interface Group { photos: Photo[]; lat: number; lon: number }
function split(photos: Photo[], radius: number) {
  const out: Group[] = [];
  for (const p of photos) {
    const g = out.at(-1);
    const here = { lat: p.lat!, lon: p.lon! };
    if (g && distance(g, here) <= radius) {
      const n = g.photos.push(p);
      // Averaging longitudes goes wrong across the date line, so step by the shortest way round.
      const dLon = ((here.lon - g.lon + 540) % 360) - 180;
      g.lat += (here.lat - g.lat) / n;
      g.lon += dLon / n;
      if (g.lon > 180) g.lon -= 360;
      else if (g.lon < -180) g.lon += 360;
    } else out.push({ photos: [p], ...here });
  }
  return out;
}

/** Groups placed photos into stops in time order, keeping the edits of stops that still exist. */
export function buildStops(photos: Photo[], radius: number, old: Stop[] = []): Stop[] {
  const off = usualOffset(photos);
  const placed = photos.filter((p) => p.lat !== undefined && p.lon !== undefined).sort((a, b) => instant(a, off) - instant(b, off));
  let groups: Group[] = [];
  for (const r of radius ? [radius] : SIZES) {
    groups = split(placed, r);
    if (groups.length <= TARGET) break;
  }
  const home = new Map(old.flatMap((s) => s.photoIds.map((id) => [id, s] as const)));
  // Each old stop goes to the new one that shares most photos with it, biggest overlap first.
  const pairs: { g: number; s: Stop; n: number }[] = [];
  groups.forEach((g, i) => {
    const count = new Map<Stop, number>();
    for (const p of g.photos) {
      const s = home.get(p.id);
      if (s) count.set(s, (count.get(s) ?? 0) + 1);
    }
    for (const [s, n] of count) pairs.push({ g: i, s, n });
  });
  pairs.sort((a, b) => b.n - a.n);
  const given = new Map<number, Stop>();
  const used = new Set<Stop>();
  for (const { g, s } of pairs)
    if (!given.has(g) && !used.has(s)) {
      given.set(g, s);
      used.add(s);
    }
  // Merging stops must not lose writing: the notes of a stop that disappears move into the one that absorbed it.
  const extra = new Map<number, string[]>();
  for (const { g, s } of pairs)
    if (!used.has(s) && s.note.trim()) {
      used.add(s);
      extra.set(g, [...(extra.get(g) ?? []), s.note.trim()]);
    }
  return groups.map((g, i) => {
    const s = given.get(i);
    const times = g.photos.map((p) => clock(p, off));
    return {
      id: s?.id ?? uid(),
      photoIds: g.photos.map((p) => p.id),
      lat: g.lat,
      lon: g.lon,
      from: Math.min(...times),
      to: Math.max(...times),
      name: s?.name,
      note: [s?.note, ...(extra.get(i) ?? [])].filter(Boolean).join("\n\n"),
      // Looked-up facts belong to a spot; drop them when the stop has moved away from it.
      look: Object.fromEntries(Object.entries(s?.look ?? {}).filter(([, l]) => distance(l, g) < 600)),
      edited: s?.edited ?? {},
      quiz: s?.quiz,
      quizTurn: s?.quizTurn,
    };
  });
}
