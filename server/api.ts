// Place lookups. The browser never talks to Nominatim or Wikipedia itself, so the
// app can identify itself, cache answers and keep to the services' usage policies:
// https://operations.osmfoundation.org/policies/nominatim/

export interface ApiEnv {
  LOOKUPS?: string;
  NOMINATIM_URL?: string;
  /** Must contain {lang}. */
  WIKIPEDIA_URL?: string;
  /** Optional contact (a URL or address) that is sent to the services in the User-Agent. */
  CONTACT?: string;
}
export type Lang = "en" | "de" | "hu";
export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

const LANGS = new Set(["en", "de", "hu"]);
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", ...headers } });

class Bad extends Error {}
export class Busy extends Error {}

/** Runs one request at a time with a minimum gap: Nominatim allows one per second for the whole app. */
export function makeGate(gapMs = 1100, maxWaiting = 25) {
  let tail: Promise<unknown> = Promise.resolve();
  let last = 0;
  let waiting = 0;
  return function gate<T>(run: () => Promise<T>): Promise<T> {
    if (waiting >= maxWaiting) return Promise.reject(new Busy());
    waiting++;
    const turn = tail.then(async () => {
      const wait = last + gapMs - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      last = Date.now();
      waiting--;
      return run();
    });
    tail = turn.catch(() => {});
    return turn;
  };
}
const localGate = makeGate();

export async function handleApi(
  req: Request,
  env: ApiEnv,
  geoFetch: Fetcher = (url, init) => localGate(() => fetch(url, init)),
): Promise<Response> {
  const url = new URL(req.url);
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (env.LOOKUPS === "off") return json({ error: "off" }, 503);
  try {
    const asked = new URLSearchParams(await req.text());
    const lang = asked.get("lang") ?? "";
    if (!LANGS.has(lang)) throw new Bad();
    let body: unknown;
    if (url.pathname === "/api/reverse") body = await reverse(coords(asked, 4), lang as Lang, env, geoFetch);
    else if (url.pathname === "/api/search") {
      const q = (asked.get("q") ?? "").trim();
      if (!q || q.length > 200) throw new Bad();
      body = await search(q, lang as Lang, env, geoFetch);
    } else if (url.pathname === "/api/highlights") body = await highlights(coords(asked, 3), lang as Lang, env);
    else return json({ error: "not found" }, 404);
    return json(body, 200, { "cache-control": "no-store" });
  } catch (e) {
    if (e instanceof Bad) return json({ error: "bad request" }, 400);
    if (e instanceof Busy) return json({ error: "busy" }, 429, { "retry-after": "10" });
    return json({ error: "lookup failed" }, 502);
  }
}

/** Rounded to what a place name (11 m) or an article nearby (110 m) needs. */
function coords(asked: URLSearchParams, decimals: number) {
  const a = asked.get("lat");
  const b = asked.get("lon");
  const lat = Number(a);
  const lon = Number(b);
  if (!a || !b || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Bad();
  return { lat: Number(lat.toFixed(decimals)), lon: Number(lon.toFixed(decimals)) };
}

const headers = (env: ApiEnv, lang: Lang) => ({
  "user-agent": `Trailbook/1.0 (photo album${env.CONTACT ? `; ${env.CONTACT}` : ""})`,
  "accept-language": lang,
  accept: "application/json",
});
const nominatim = (env: ApiEnv) => env.NOMINATIM_URL ?? "https://nominatim.openstreetmap.org";
const wikipedia = (env: ApiEnv, lang: Lang) => (env.WIKIPEDIA_URL ?? "https://{lang}.wikipedia.org").replace("{lang}", lang);

async function read(res: Response) {
  if (res.status === 429) throw new Busy();
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as any;
}

/** Cities are too big for one name, so they get the district as well. Numbered administrative units say nothing. */
export function placeName(address: Record<string, string> = {}, fallback = "") {
  const country = address.country ?? "";
  if (address.city) {
    const part = [address.quarter, address.suburb, address.neighbourhood].find((x) => x && !/\d|\bmunicip/i.test(x));
    return { name: part && part !== address.city ? `${part}, ${address.city}` : address.city, country };
  }
  return { name: address.town ?? address.village ?? address.municipality ?? address.county ?? address.state ?? fallback, country };
}

async function reverse(p: { lat: number; lon: number }, lang: Lang, env: ApiEnv, geoFetch: Fetcher) {
  const ask = async (zoom: string) => {
    const q = new URLSearchParams({ format: "jsonv2", lat: String(p.lat), lon: String(p.lon), zoom, addressdetails: "1", "accept-language": lang });
    return read(await geoFetch(`${nominatim(env)}/reverse?${q}`, { headers: headers(env, lang) }));
  };
  const near = await ask("16");
  // Open sea and similar spots have no address: that is an answer, not a failure.
  if (near.error) return { name: "", country: "" };
  if (near.address?.city) return placeName(near.address);
  // Outside cities the closest name is often a farm or hamlet nobody knows, so ask for the municipality.
  const wide = await ask("10");
  return wide.error ? placeName(near.address, near.name) : placeName(wide.address, wide.name);
}

async function search(q: string, lang: Lang, env: ApiEnv, geoFetch: Fetcher) {
  const p = new URLSearchParams({ format: "jsonv2", q, limit: "6", "accept-language": lang });
  const d = await read(await geoFetch(`${nominatim(env)}/search?${p}`, { headers: headers(env, lang) }));
  return (d as any[]).map((r) => ({ label: String(r.display_name), lat: Number(r.lat), lon: Number(r.lon) }));
}

export interface Highlight { title: string; text: string; url: string }

async function wiki(env: ApiEnv, site: Lang, params: Record<string, string>) {
  const q = new URLSearchParams({ action: "query", format: "json", formatversion: "2", redirects: "1", ...params });
  return read(await fetch(`${wikipedia(env, site)}/w/api.php?${q}`, { headers: headers(env, site) }));
}
const EXTRACT = { exintro: "1", explaintext: "1", exsentences: "2", exlimit: "20", inprop: "url", pvipdays: "30" };

/** One or two well-read articles near the stop, always from the Wikipedia of the album language. */
async function highlights(p: { lat: number; lon: number }, lang: Lang, env: ApiEnv): Promise<Highlight[]> {
  const near = { generator: "geosearch", ggscoord: `${p.lat}|${p.lon}`, ggsradius: "3000", ggslimit: "20" };
  const own = await wiki(env, lang, { ...near, prop: "extracts|info|pageviews|coordinates", colimit: "20", codistancefrompoint: `${p.lat}|${p.lon}`, ...EXTRACT });
  let found = rank(own.query?.pages ?? []);
  if (found.length < 2 && lang !== "en") try {
    // Many German and Hungarian articles carry no coordinates. English ones usually do and link to them.
    const en = await wiki(env, "en", { ...near, prop: "langlinks", lllang: lang, lllimit: "20" });
    const titles = ((en.query?.pages ?? []) as any[]).flatMap((x) => (x.langlinks ?? []).map((l: any) => l.title as string));
    if (titles.length) {
      const more = await wiki(env, lang, { titles: titles.slice(0, 20).join("|"), prop: "extracts|info|pageviews", ...EXTRACT });
      const seen = new Set(found.map((h) => h.title));
      found = [...found, ...rank(more.query?.pages ?? []).filter((h) => !seen.has(h.title))];
    }
  } catch (e) {
    if (!found.length) throw e;
  }
  return found.slice(0, 2);
}

export function rank(pages: any[]): Highlight[] {
  const score = (x: any) => {
    const views = Object.values((x.pageviews ?? {}) as Record<string, number | null>).reduce<number>((a, b) => a + (b ?? 0), 0);
    return Math.log10(views + 10) - (x.coordinates?.[0]?.dist ?? 1000) / 2000;
  };
  return pages
    .filter((x) => x.extract && x.extract.length > 40 && !x.missing)
    .sort((a, b) => score(b) - score(a))
    .map((x) => ({ title: String(x.title), text: String(x.extract).trim(), url: String(x.fullurl ?? "") }));
}
