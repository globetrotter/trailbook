import type { Highlight, Lang } from "./types";

const get = async (path: string, params: Record<string, string>, signal?: AbortSignal) => {
  const r = await fetch(`/api/${path}?${new URLSearchParams(params)}`, { signal });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
};
// About 11 m: precise enough for a street, and it lets the server reuse answers.
const at = (p: { lat: number; lon: number }, lang: Lang) => ({ lat: p.lat.toFixed(4), lon: p.lon.toFixed(4), lang });

export const placeAt = (p: { lat: number; lon: number }, lang: Lang, signal?: AbortSignal): Promise<{ name: string; country: string }> => get("reverse", at(p, lang), signal);
export const highlightsAt = (p: { lat: number; lon: number }, lang: Lang, signal?: AbortSignal): Promise<Highlight[]> => get("highlights", at(p, lang), signal);
export const searchPlaces = (q: string, lang: Lang): Promise<{ label: string; lat: number; lon: number }[]> => get("search", { q, lang });
