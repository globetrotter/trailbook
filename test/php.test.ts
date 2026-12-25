import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { handleApi } from "../server/api";

// The PHP lookups must answer exactly like the TypeScript ones.
const asked: { url: URL; agent: string }[] = [];
const long = (s: string) => `${s} – egy elég hosszú bevezető ahhoz, hogy megjelenjen a történetben.`;
function upstream(u: URL): unknown {
  const q = u.searchParams;
  if (u.pathname === "/geo/search") return [{ display_name: "Nápoly, Olaszország", lat: "40.8358846", lon: "14.2487679" }];
  if (u.pathname === "/geo/reverse") {
    if (q.get("lat") === "0.5") return { error: "Unable to geocode" };
    if (q.get("lat") === "41.9") return { address: { quarter: "Trastevere", suburb: "Municipio Roma I", city: "Róma", country: "Olaszország" } };
    return q.get("zoom") === "16" ? { address: { hamlet: "Masseria Curato", town: "Pompei", country: "Italien" } } : { address: { town: "Pompei", country: "Italien" } };
  }
  if (q.get("titles")) return { query: { pages: [{ title: "Vezúv", extract: long("A Vezúv vulkán"), fullurl: "https://hu.wikipedia.org/wiki/Vez%C3%BAv" }, { title: "Rövid", extract: "x" }] } };
  if (u.pathname.startsWith("/en/") && q.get("prop") === "langlinks") return { query: { pages: [{ title: "Vesuvius", langlinks: [{ title: "Vezúv" }] }] } };
  if (u.pathname.startsWith("/hu/")) return { query: { pages: [{ title: "Colosseum", extract: long("A Colosseum"), pageviews: { a: 5, b: null }, coordinates: [{ dist: 12.5 }], fullurl: "https://hu.wikipedia.org/wiki/Colosseum" }] } };
  return { query: { pages: ["Alley", "Cathedral", "Bridge"].map((title, i) => ({ title, extract: long(title), pageviews: { a: [3, 9000, 200][i] }, fullurl: `https://en.wikipedia.org/wiki/${title}` })) } };
}

const post = (path: string) => ({ method: "POST", body: new URLSearchParams(path.split("?")[1]) });

const hasPhp = spawnSync("php", ["-r", "exit(extension_loaded('curl') ? 0 : 1);"]).status === 0;
describe.skipIf(!hasPhp)("lookups in PHP", () => {
  let mock: Server;
  let php: ChildProcess;
  let root: string;
  let dir: string;
  let base: string;
  let env: Record<string, string>;
  beforeAll(async () => {
    mock = createServer((req, res) => {
      const url = new URL(req.url!, "http://x");
      asked.push({ url, agent: req.headers["user-agent"] ?? "" });
      if (url.searchParams.get("q") === "tele") res.statusCode = 429;
      if (url.searchParams.get("q") === "kaputt") res.statusCode = 500;
      res.end(JSON.stringify(upstream(url)));
    });
    await new Promise<void>((ok) => mock.listen(0, "127.0.0.1", ok));
    const up = `http://127.0.0.1:${(mock.address() as AddressInfo).port}`;
    env = { NOMINATIM_URL: `${up}/geo`, WIKIPEDIA_URL: `${up}/{lang}` };
    root = mkdtempSync(join(tmpdir(), "trailbook-"));
    dir = join(root, "api");
    cpSync("web/api", dir, { recursive: true });
    cpSync("web/numbers", join(root, "numbers"), { recursive: true });
    const port = 20000 + (process.pid % 20000);
    base = `http://127.0.0.1:${port}`;
    php = spawn("php", ["-S", `127.0.0.1:${port}`, join(dir, "index.php")], { env: { ...process.env, ...env, NO_PROXY: "127.0.0.1", no_proxy: "127.0.0.1" }, stdio: "ignore" });
    for (let i = 0; i < 50; i++) {
      if (await fetch(base).then(() => true, () => false)) break;
      await new Promise((r) => setTimeout(r, 100));
    }
  });
  afterAll(() => {
    php?.kill();
    mock?.close();
    rmSync(root, { recursive: true, force: true });
  });

  it("answers like the TypeScript server", { timeout: 30_000 }, async () => {
    for (const path of [
      "/api/reverse?lat=41.9&lon=12.5&lang=hu",
      "/api/reverse?lat=40.75&lon=14.48&lang=de",
      "/api/reverse?lat=0.5&lon=0.5&lang=en",
      "/api/search?q=N%C3%A1poly&lang=hu",
      "/api/search?q=tele&lang=hu",
      "/api/search?q=kaputt&lang=hu",
      "/api/highlights?lat=41.9&lon=12.5&lang=en",
      "/api/highlights?lat=41.9&lon=12.5&lang=hu",
      "/api/reverse?lat=41.90004&lon=12.49996&lang=de",
      "/api/highlights?lat=41.90049&lon=-12.50049&lang=en",
      "/api/highlights?lat=91&lon=12.5&lang=hu",
      "/api/highlights?lat=41.9&lon=12.5&lang=fr",
      "/api/search?q=&lang=en",
      "/api/other?lang=en",
    ]) {
      asked.length = 0;
      const a = await handleApi(new Request(`http://x${path.split("?")[0]}`, post(path)), env, fetch);
      const wanted = asked.splice(0).map((x) => [...x.url.searchParams].sort().join("&"));
      const b = await fetch(base + path.split("?")[0], post(path));
      expect({ status: b.status, body: await b.json() }, path).toEqual({ status: a.status, body: await a.json() });
      expect(asked.map((x) => [...x.url.searchParams].sort().join("&")), path).toEqual(wanted);
      for (const x of asked) expect(x.agent).toMatch(/^Trailbook\//);
    }
  });
  it("remembers answers and turns other websites away", async () => {
    asked.length = 0;
    expect((await fetch(`${base}/api/reverse`, { method: "POST", body: new URLSearchParams(`lat=41.9&lon=12.5&lang=hu`) })).status).toBe(200);
    expect(asked).toHaveLength(0);
    // fetch may not set Sec-Fetch-Site itself, so ask with curl.
    const r = spawnSync("curl", ["-s", "--noproxy", "*", "-o", "/dev/null", "-w", "%{http_code}", "-H", "Sec-Fetch-Site: cross-site", "-d", "q=a&lang=en", `${base}/api/search`]);
    expect(r.stdout.toString()).toBe("403");
  });
  it("adds up albums and exports, and nothing else", async () => {
    const count = (body: string) => fetch(`${base}/api/count`, { method: "POST", body: new URLSearchParams(body) }).then((r) => r.status);
    const file = join(dir, "counts", "counts.json");
    for (const bad of ["", "event=other", "event=export&format=exe&album=new", "event=export&format=pdf", "event[]=created", "event=created&by=robot", "event=created&by[]=agent", "event=script", "event=script&formats=html,exe", "event=script&formats[]=html", "event=export&format[]=pdf&album[]=new"]) expect(await count(bad), bad).toBe(400);
    expect(existsSync(file)).toBe(false);
    const good = ["event=created", "event=created&by=person", "event=created", "event=created&by=agent", "event=export&format=html&album=new&by=agent", "event=script&formats=html,pdf,html", "event=export&format=html&album=new", "event=export&format=pdf&album=again", "event=export&format=html&album=earlier"];
    expect(await Promise.all(good.map(count))).toEqual(good.map(() => 200));
    const text = readFileSync(file, "utf8");
    expect(JSON.parse(text)).toEqual({ [new Date().toISOString().slice(0, 7)]: { created: 3, html: 2, finished: 1, pdf: 1, later: 1, agent_created: 1, agent_html: 1, agent_finished: 1, script: 1, script_html: 1, script_pdf: 1 } });
    expect(readFileSync(join(dir, "counts", ".htaccess"), "utf8")).toContain("denied");
    const page = spawnSync("php", [join(dir, "..", "numbers", "index.php")]).stdout.toString();
    const row = (name: string) => [...page.matchAll(new RegExp(`<tr><th scope="row">${name}</th>(.*)</tr>`, "g"))].map((m) => [...m[1].matchAll(/<td>(.*?)<\/td>/g)].map((c) => c[1]));
    expect(row("Albums created")).toEqual([["3", "1", "1"]]);
    expect(row("Not exported")).toEqual([["1 to 2", "0", "–"]]);
    expect(row("Files exported")).toEqual([["3", "1", "2"]]);
    expect(row("HTML album")).toEqual([["2", "1", "1"]]);
    // A damaged file is left for a person to look at, not started again from zero.
    writeFileSync(file, "{");
    expect(await count("event=created")).toBe(502);
    expect(readFileSync(file, "utf8")).toBe("{");
    rmSync(join(dir, "counts"), { recursive: true });
  });
  it("turns people away at once when the queue is full", async () => {
    const hold = `for ($i = 0; $i < 5; $i++) { $f[$i] = fopen($argv[1] . "/queue$i", "c"); flock($f[$i], LOCK_EX); } echo "held"; fgets(STDIN);`;
    const holder = spawn("php", ["-r", hold, join(dir, "cache")]);
    try {
      await new Promise((r) => holder.stdout.once("data", r));
      const start = Date.now();
      expect((await fetch(`${base}/api/search`, { method: "POST", body: new URLSearchParams(`q=full&lang=en`) })).status).toBe(429);
      expect(Date.now() - start).toBeLessThan(1000);
    } finally {
      const gone = new Promise((r) => holder.once("exit", r));
      holder.stdin.end();
      await gone;
    }
    expect((await fetch(`${base}/api/search`, { method: "POST", body: new URLSearchParams(`q=full&lang=en`) })).status).toBe(200);
  });
  it("limits one visitor without storing the address, and still gives remembered answers", async () => {
    const file = join(dir, "cache", "visitors");
    const ask = (lat: number) => fetch(`${base}/api/highlights`, { method: "POST", body: new URLSearchParams(`lat=${lat}&lon=1&lang=en`) }).then((r) => r.status);
    expect(await ask(10)).toBe(200);
    const text = readFileSync(file, "utf8");
    expect(text).not.toContain("127.0.0.1");
    const seen = JSON.parse(text);
    for (const k of Object.keys(seen.counts)) seen.counts[k] = 300;
    writeFileSync(file, JSON.stringify(seen));
    const status = await ask(11);
    // The count starts again when a new window begins.
    if (Math.floor(Date.now() / 600_000) === seen.window) expect(status).toBe(429);
    expect(await ask(10)).toBe(200);
    rmSync(file);
  });
  it("keeps one second between requests to Nominatim, also when several arrive at once", { timeout: 20_000 }, async () => {
    const at: number[] = [];
    const watch = () => at.push(Date.now());
    mock.on("request", watch);
    await Promise.all(["x1", "x2", "x3"].map((q) => fetch(`${base}/api/search`, { method: "POST", body: new URLSearchParams(`q=${q}&lang=en`) })));
    mock.off("request", watch);
    expect(at).toHaveLength(3);
    for (const i of [1, 2]) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(1000);
  });
});
