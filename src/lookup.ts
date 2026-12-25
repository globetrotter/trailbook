import { placeFromTiles } from "./tileplace";
import type { Highlight, Lang } from "./types";

// The questions travel in the body, because web servers write addresses into their logs.
const ask = async (path: string, params: Record<string, string>, signal?: AbortSignal) => {
  const r = await fetch(`/api/${path}`, { method: "POST", body: new URLSearchParams(params), signal });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
};
type Point = { lat: number; lon: number };
const at = (p: Point, lang: Lang, digits: number) => ({ lat: p.lat.toFixed(digits), lon: p.lon.toFixed(digits), lang });

/** About 11 m: precise enough for a street, and it lets the server reuse answers. */
export const placeAt = (p: Point, lang: Lang, signal?: AbortSignal): Promise<{ name: string; country: string }> =>
  ask("reverse", at(p, lang, 4), signal).catch((e: Error) => {
    if (e.message === "429" || e.message === "502") return placeFromTiles(p, lang, signal);
    throw e;
  });
/** About 110 m is enough to find what is nearby. */
export const highlightsAt = (p: Point, lang: Lang, signal?: AbortSignal): Promise<Highlight[]> => ask("highlights", at(p, lang, 3), signal);
export const searchPlaces = (q: string, lang: Lang): Promise<{ label: string; lat: number; lon: number }[]> => ask("search", { q, lang });
