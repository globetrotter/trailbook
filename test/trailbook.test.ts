import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleApi, makeGate, placeName, rank } from "../server/api";
import { HELP, words } from "../src/i18n";
import { LOCAL, PAGES, helpPage, llms, texts } from "../scripts/help.mjs";
import { imprintPage, privacyPage, readOperator } from "../scripts/legal.mjs";
import { goodPlace, imageMeta, isHeif, moovMeta, parseOffset, videoMeta } from "../src/meta";
import { type QuizSource, makeQuiz } from "../src/quiz";
import { shortAddress, siteAddress } from "../src/share";
import { buildStops, clock, instant } from "../src/stops";
import { nameFrom } from "../src/tileplace";
import type { Photo } from "../src/types";

const demo = (n: string) => new Uint8Array(readFileSync(`public/demo/${n}`));
const photo = (id: string, lat: number | undefined, lon: number | undefined, t: number, more: Partial<Photo> = {}): Photo => ({ id, kind: "image", name: id, size: 1, w: 4, h: 3, lat, lon, t: t * 60000, off: 0, ...more });

describe("the finished albums on the start page", () => {
  it.each(["en", "de", "hu"] as const)("are complete in %s and carry no script of their own", (l) => {
    const page = readFileSync(`public/example/${l}.html`, "utf8");
    expect(page).toContain(`<html lang="${l}">`);
    expect([...page.matchAll(/<script(?![^>]*type=)([^>]*)>/g)].map((m) => m[1])).toEqual([' src="/example/start.js"', ' src="/export/viewer.js"']);
    const { story, home } = JSON.parse(/id="story">(.*?)<\/script>/s.exec(page)![1]);
    expect(home).toBe("https://trailbook.tothgati.de/");
    for (const s of story.stops) {
      expect(s.note).not.toBe("");
      for (const p of s.photos) expect(page).toContain(`id="p-${p.id}"`);
    }
  });
});

describe("metadata", () => {
  it.each([
    ["trastevere.jpg", 41.8896, 12.4695, "2026-05-09T18:42"],
    ["gelato.png", 41.8911, 12.4931, "2026-05-10T11:30"],
    ["fresco.webp", 40.7502, 14.4838, "2026-05-12T11:15"],
    ["naples.heic", 40.8322, 14.2465, "2026-05-11T10:05"],
  ])("reads place and time from %s", async (file, lat, lon, when) => {
    const m = await imageMeta(demo(file));
    expect(m.lat).toBeCloseTo(lat, 4);
    expect(m.lon).toBeCloseTo(lon, 4);
    expect(new Date(m.t!).toISOString().slice(0, 16)).toBe(when);
    expect(m.off).toBe(120);
  });
  it("leaves a photo without GPS unplaced", async () => {
    const m = await imageMeta(demo("pizza.jpg"));
    expect(m.lat).toBeUndefined();
    expect(m.t).toBeDefined();
  });
  it("survives damaged files", async () => {
    expect(await imageMeta(demo("naples.heic").slice(0, 300))).toEqual({});
    expect(await imageMeta(new Uint8Array(40))).toEqual({});
    expect(await videoMeta(new Blob([new Uint8Array(500)]))).toEqual({});
  });
  it("recognises the long brand list of iOS 18 and later", () => {
    const brands = ["heic", "\0\0\0\0", "mif1", "MiHB", "MiHA", "heix", "MiHE", "MiPr", "miaf", "heic", "tmap", "mif1"];
    const b = new Uint8Array(80);
    b[3] = 8 + brands.length * 4;
    b.set(new TextEncoder().encode(`ftyp${brands.join("")}`), 4);
    expect(isHeif(b)).toBe(true);
    expect(isHeif(demo("trastevere.jpg"))).toBe(false);
  });
  it("reads a clip", async () => {
    const m = await videoMeta(new Blob([demo("boat.mov")]));
    expect(m.lat).toBeCloseTo(40.627, 3);
    expect(m.utc).toBe(Date.UTC(2026, 4, 13, 9));
  });
  it("prefers the iPhone's local clip time", () => {
    const m = moovMeta(new TextEncoder().encode("xxxx+47.5562+009.3787+400/yy2026-05-01T10:20:30+0200zz"));
    expect(m).toMatchObject({ lat: 47.5562, lon: 9.3787, off: 120, t: Date.UTC(2026, 4, 1, 10, 20, 30) });
  });
  it("rejects empty positions and reads offsets", () => {
    expect(goodPlace(0, 0)).toBeUndefined();
    expect(goodPlace(NaN, 4)).toBeUndefined();
    expect(parseOffset("-05:30")).toBe(-330);
  });
});

describe("stops", () => {
  it("follows time, so returning to a place makes a new stop", () => {
    const s = buildStops([photo("c", 47, 8, 30), photo("a", 47, 8, 1), photo("b", 48, 8, 20)], 1000);
    expect(s.map((x) => x.photoIds)).toEqual([["a"], ["b"], ["c"]]);
  });
  it("orders by real time across time zones", () => {
    const p = [photo("later", 48, 8, 600, { off: 540 }), photo("early", 47, 8, 590, { off: 600 })];
    expect(instant(p[1], 0)).toBeLessThan(instant(p[0], 0));
    expect(buildStops(p, 1000)[0].photoIds).toEqual(["early"]);
  });
  it("shows clips that only know UTC in the trip's local time", () => {
    expect(clock(photo("v", 1, 1, 0, { t: undefined, off: undefined, utc: 0 }), 120)).toBe(7200000);
  });
  it("keeps edits when photos are added and when stops merge", () => {
    const a = [photo("a", 47, 8, 1), photo("b", 47.01, 8, 2)];
    const one = buildStops(a, 400);
    one[0].name = "Home";
    one[0].note = "first";
    one[1].note = "second";
    const more = buildStops([...a, photo("z", 47, 8, 0)], 400, one);
    expect(more[0]).toMatchObject({ id: one[0].id, name: "Home", note: "first" });
    const merged = buildStops(a, 5000, one);
    expect(merged).toHaveLength(1);
    expect(merged[0].note.split("\n\n").sort()).toEqual(["first", "second"]);
  });
  it("groups across the date line", () => {
    const s = buildStops([photo("a", 0, 179.999, 1), photo("b", 0, -179.999, 2)], 400);
    expect(s).toHaveLength(1);
    expect(Math.abs(s[0].lon)).toBeGreaterThan(179.9);
  });
  it("keeps a large trip to a readable number of stops", () => {
    const p = Array.from({ length: 1000 }, (_, i) => photo(`p${i}`, 41 + (i / 1000) * 2, 12 + Math.sin(i / 40), i));
    const s = buildStops(p, 0);
    expect(s.length).toBeLessThanOrEqual(40);
    expect(s.flatMap((x) => x.photoIds)).toHaveLength(1000);
  });
});

describe("lookups", () => {
  afterEach(() => vi.unstubAllGlobals());
  const call = (path: string, geo?: any) => handleApi(new Request(`http://x${path.split("?")[0]}`, { method: "POST", body: new URLSearchParams(path.split("?")[1]) }), {}, geo);
  it("refuses bad input", async () => {
    for (const p of ["/api/reverse?lat=99&lon=1&lang=en", "/api/reverse?lat=1&lon=1&lang=fr", "/api/reverse?lon=1&lang=en", "/api/search?q=&lang=en"]) expect((await call(p)).status).toBe(400);
  });
  it("asks for names in the album language", async () => {
    let asked = "";
    const r = await call("/api/reverse?lat=41.9&lon=12.5&lang=hu", async (u: string) => ((asked = u), Response.json({ address: { suburb: "Trastevere", city: "Róma", country: "Olaszország" } })));
    expect(asked).toContain("accept-language=hu");
    expect(await r.json()).toEqual({ name: "Trastevere, Róma", country: "Olaszország" });
    expect(placeName({ quarter: "Trastevere", suburb: "Municipio Roma I", city: "Rome" }).name).toBe("Trastevere, Rome");
    expect(placeName({ suburb: "Municipalità 1", city: "Naples" }).name).toBe("Naples");
  });
  it("names a small place by its municipality, not the nearest farm", async () => {
    const r = await call("/api/reverse?lat=40.75&lon=14.48&lang=en", async (u: string) =>
      Response.json({ address: u.includes("zoom=16") ? { hamlet: "Masseria Curato", town: "Pompei", country: "Italy" } : { town: "Pompei", country: "Italy" } }));
    expect(await r.json()).toEqual({ name: "Pompei", country: "Italy" });
  });
  it("fills missing Hungarian highlights through English links, never with English text", async () => {
    vi.stubGlobal("fetch", async (u: string) => {
      const x = new URL(u);
      if (x.hostname.startsWith("en")) return Response.json({ query: { pages: [{ title: "Colosseum", extract: "English text that must never be shown here at all.", langlinks: [{ lang: "hu", title: "Colosseum" }] }] } });
      if (x.searchParams.get("titles")) return Response.json({ query: { pages: [{ title: "Colosseum", extract: "A Colosseum a legnagyobb ókori amfiteátrum Rómában.", fullurl: "https://hu.wikipedia.org/wiki/Colosseum" }] } });
      return Response.json({});
    });
    const h: any = await (await call("/api/highlights?lat=41.9&lon=12.5&lang=hu")).json();
    expect(h).toHaveLength(1);
    expect(h[0].text).toMatch(/^A Colosseum/);
  });
  it("prefers well-read articles", () => {
    const text = "A sufficiently long introduction for this article.";
    expect(rank([{ title: "Alley", extract: text, pageviews: { a: 3 } }, { title: "Cathedral", extract: text, pageviews: { a: 4000 } }])[0].title).toBe("Cathedral");
  });
  it("spaces requests and turns away a crowd", async () => {
    const gate = makeGate(30, 2);
    const at: number[] = [];
    const go = () => gate(async () => at.push(Date.now()));
    await go();
    const two = [go(), go()];
    await expect(go()).rejects.toThrow();
    await Promise.all(two);
    expect(at[1] - at[0]).toBeGreaterThanOrEqual(28);
    expect(at[2] - at[1]).toBeGreaterThanOrEqual(28);
  });
  it("can be switched off", async () => {
    expect((await handleApi(new Request("http://x/api/search", { method: "POST", body: new URLSearchParams("q=a&lang=en") }), { LOOKUPS: "off" })).status).toBe(503);
  });
});

describe("quiz", () => {
  const places = JSON.parse(readFileSync("public/demo/places.json", "utf8")) as any[];
  const trip = (l: "en" | "de" | "hu"): QuizSource[] => places.map((p, i) => ({ id: `s${i}`, lat: p.lat, lon: p.lon, name: p.text[l].name, highlights: p.text[l].highlights }));
  it.each(["en", "de", "hu"] as const)("asks a fair question at every demo stop in %s", (l) => {
    const all = trip(l);
    for (let turn = 0; turn < 6; turn++)
      all.forEach((s, i) => {
        const q = makeQuiz(all.map((x) => ({ ...x, turn })), i, l)!;
        expect(q.options).toHaveLength(3);
        expect(new Set(q.options).size).toBe(3);
        const right = q.options[q.answer];
        expect(right).toBeTruthy();
        // The question must not give its own answer away.
        expect(q.quote ?? "", `${s.name}: ${q.quote}`).not.toContain(right);
        expect(q).toEqual(makeQuiz(all.map((x) => ({ ...x, turn })), i, l));
      });
  });
  it("hides Hungarian word endings of the answer", () => {
    const base = { lat: 1, lon: 1, name: "x" };
    const h = (title: string, text: string) => ({ title, text, url: "" });
    const q = makeQuiz([{ ...base, id: "a", highlights: [h("Nápoly", "Kikötőváros a tengerparton. A Nápolyi-öböl partján, Nápolyban sok a látnivaló.")] }, { ...base, id: "b", highlights: [h("Bécs", ""), h("Róma", "")] }], 0, "hu")!;
    expect(q.quote).not.toMatch(/nápoly/i);
  });
  it("never offers a name that is almost the answer", () => {
    const h = (title: string) => ({ title, text: `${title} is an ancient Roman town that was buried by ash.`, url: "" });
    const q = makeQuiz([{ id: "a", lat: 1, lon: 1, name: "a", highlights: [h("Pompeii"), h("Pompei"), h("Herculaneum"), h("Capri"), h("Stabiae")] }], 0, "en")!;
    expect(q.options).toContain("Pompeii");
    expect(q.options).not.toContain("Pompei");
  });
  it("falls back to the distance, and stays silent without facts", () => {
    const bare = (id: string, lat: number): QuizSource => ({ id, lat, lon: 8, name: id, highlights: [] });
    const q = makeQuiz([bare("Bern", 47), bare("Basel", 47.6)], 1, "de")!;
    expect(q.ask).toContain("Bern");
    expect(q.options[q.answer]).toBe("67 km");
    expect(makeQuiz([bare("Bern", 47)], 0, "de")).toBeUndefined();
  });
  it("uses the person's own question, and none when switched off", () => {
    const s: QuizSource = { id: "a", lat: 1, lon: 1, name: "a", highlights: [], own: { ask: "Who fell in?", right: "Dad", wrong: ["Mum", "", "dad"] } };
    const q = makeQuiz([s], 0, "en")!;
    expect(q.options.slice().sort()).toEqual(["Dad", "Mum"]);
    expect(q.options[q.answer]).toBe("Dad");
    expect(makeQuiz([{ ...trip("en")[0], own: "off" }], 0, "en")).toBeUndefined();
  });
  it("stays with its stop when photos are added", () => {
    const one = buildStops([photo("a", 47, 8, 1)], 400);
    one[0].quiz = "off";
    expect(buildStops([photo("a", 47, 8, 1), photo("b", 47, 8, 2)], 400, one)[0].quiz).toBe("off");
  });
});

it("has every phrase, with the same blanks, in all three languages", () => {
  const blanks = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const [k, v] of Object.entries(words.en)) for (const l of ["de", "hu"] as const) expect(blanks(words[l][k as keyof typeof words.en]), `${l}.${k}`).toBe(blanks(v));
});

describe("names from the map tiles", () => {
  const at = (kind: string, name: string, metres: number) => ({ kind, name, metres });
  it("prefers the place whose usual size reaches the stop", () => {
    expect(nameFrom([at("village", "Salmsach", 590), at("town", "Romanshorn", 1033)], [])).toBe("Romanshorn");
    expect(nameFrom([at("city", "Rom", 1190), at("country", "Vatikan", 200)], [at("neighbourhood", "Trastevere", 711)])).toBe("Trastevere, Rom");
    expect(nameFrom([at("city", "Neapel", 453)], [at("neighbourhood", "Pizzofalcone", 71), at("suburb", "San Ferdinando", 212)])).toBe("San Ferdinando, Neapel");
  });
  it("gives no name far from everything", () => {
    expect(nameFrom([at("village", "Stechelberg", 7510)], [])).toBe("");
  });
});

describe("legal pages", () => {
  const fonts = { title: "/a.woff2", text: "/b.woff2" };
  it("read the operator's details and escape them", () => {
    const o = readOperator("Erika Muster & Co\nMusterweg 1\r\n12345 Musterstadt\n\nerika@example.org\n");
    expect(o).toMatchObject({ name: "Erika Muster & Co", address: ["Musterweg 1", "12345 Musterstadt"], email: "erika@example.org", phone: undefined });
    for (const page of [imprintPage(o, fonts), privacyPage(o, fonts)]) {
      expect(page).toContain("Erika Muster &#38; Co<br>Musterweg 1<br>12345 Musterstadt");
      expect(page).not.toContain("undefined");
    }
  });
  it("refuse incomplete details", () => {
    expect(() => readOperator("Erika Muster\nerika@example.org")).toThrow();
    expect(readOperator("Erika Muster\nMusterweg 1\n12345 Musterstadt\nerika@example.org\n+49 30 123456").phone).toBe("+49 30 123456");
  });
});

describe("the address in shared links", () => {
  const at = (href?: string) => {
    vi.stubGlobal("document", { querySelector: () => href && { href } });
    const url = siteAddress();
    vi.unstubAllGlobals();
    return url;
  };
  it("is the site's own, and never one that only works on this computer", () => {
    expect(at("https://example.org/")).toBe("https://example.org/");
    for (const x of [`${LOCAL}/`, undefined]) expect(at(x)).toBe("https://trailbook.tothgati.de/");
    expect(shortAddress("https://example.org/")).toBe("example.org");
  });
  it("is filled in where the upload looks for it", () => {
    expect(readFileSync("index.html", "utf8")).toContain(`<link rel="canonical" href="${LOCAL}/" />`);
  });
});

describe("how-to pages", () => {
  const langs = ["en", "de", "hu"] as const;
  it("say the same in all three languages", () => {
    for (const l of langs) {
      for (const k of ["steps", "uses", "faq"] as const) expect(texts[l][k], `${l}.${k}`).toHaveLength(texts.en[k].length);
      expect(Object.keys(texts[l])).toEqual(Object.keys(texts.en));
      expect(HELP[l]).toBe(`/${PAGES[l]}`);
    }
  });
  it("name the same uses as the start page", () => {
    for (const l of langs) {
      const w = words[l];
      expect([[w.use1, w.use1Text], [w.use2, w.use2Text], [w.use3, w.use3Text], [w.use4, w.use4Text]], l).toEqual(texts[l].uses);
      expect(w.usesTitle).toBe(texts[l].usesTitle);
    }
  });
  it("carry their questions as structured data", () => {
    for (const l of langs) {
      const page = helpPage(l, { title: "/a", titleExt: "/b", text: "/c", textExt: "/d" });
      const found = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(page)![1]);
      expect(found.mainEntity).toHaveLength(texts[l].faq.length);
      expect(page).toContain(`${LOCAL}/llms.txt`);
      expect(page).not.toContain("undefined");
    }
  });
  it("tell agents only what exists", () => {
    const agent = readFileSync("src/agent.ts", "utf8");
    for (const [, name] of llms.matchAll(/window\.trailbook\.(\w+)/g)) expect(agent).toMatch(new RegExp(`window as any\\)\\.trailbook = \\{[^}]*\\b${name}\\b`));
    for (const name of ["album_status", "edit_album", "place_photos", "export_album"]) expect(agent).toContain(`name: "${name}"`);
    const command = readFileSync("scripts/album.mjs", "utf8");
    for (const [, option] of llms.matchAll(/--([a-z-]+)/g)) expect(command, option).toMatch(new RegExp(`"?${option}"?: \\{ type`));
    // Some servers send plain text without saying which characters it uses.
    expect(llms).toMatch(/^[\x20-\x7e\n]*$/);
  });
});
