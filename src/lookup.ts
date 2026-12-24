import type { Highlight, Lang } from "./types";

const get = async (path: string, params: Record<string, string>, signal?: AbortSignal) => {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(`/api/${path}?${new URLSearchParams(params)}`, { signal });
    if (r.ok) return r.json();
    if (r.status !== 429 || attempt === 3) throw new Error(String(r.status));
    await new Promise((ok) => setTimeout(ok, 4000 * (attempt + 1)));
  }
};
// About 11 m: precise enough for a street, and it lets the server reuse answers.
const at = (p: { lat: number; lon: number }, lang: Lang) => ({ lat: p.lat.toFixed(4), lon: p.lon.toFixed(4), lang });

export async function lookUp(p: { lat: number; lon: number }, lang: Lang, signal?: AbortSignal) {
  const [place, highlights] = await Promise.all([
    get("reverse", at(p, lang), signal) as Promise<{ name: string; country: string }>,
    get("highlights", at(p, lang), signal) as Promise<Highlight[]>,
  ]);
  return { ...place, highlights, lat: p.lat, lon: p.lon };
}
export const searchPlaces = (q: string, lang: Lang): Promise<{ label: string; lat: number; lon: number }[]> => get("search", { q, lang });
