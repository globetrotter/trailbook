import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { between, script } from "../src/formats/film";
import { type Face, readFont, runs, wrap } from "../src/formats/font";
import { rows } from "../src/formats/book";
import { cleanAlbum } from "../src/formats/keep";
import { mp4 } from "../src/formats/mp4";
import { Pdf, jpegSize } from "../src/formats/pdf";
import { gpx, kml } from "../src/formats/route";
import { degrees, frame, line, on, world } from "../src/formats/still";
import { ZipWriter, readZip } from "../src/formats/zip";
import type { Story } from "../src/types";

const stop = (i: number, more = {}) => ({ id: `s${i}`, name: `Stop ${i}`, country: "", dates: "1 May", note: "", lat: 47 + i / 10, lon: 8, highlights: [], photos: [{ id: `p${i}`, kind: "image" as const, w: 4, h: 3, when: "" }], ...more });
const story = (n: number): Story => ({ title: "A <b> & \"c\"\u0007", lang: "en", dates: "", stops: Array.from({ length: n }, (_, i) => stop(i)) });

describe("ZIP", () => {
  it("gives back what went in", async () => {
    const z = new ZipWriter();
    await z.add("a.txt", new Blob(["123456789"]));
    await z.add("ő/b", new Blob([]));
    const file = z.finish("x/y");
    const all = await readZip(file);
    expect([...all.keys()]).toEqual(["a.txt", "ő/b"]);
    expect(await all.get("a.txt")!.text()).toBe("123456789");
    // The well-known check value of CRC-32.
    expect(new DataView(await file.arrayBuffer()).getUint32(14, true)).toBe(0xcbf43926);
  });
  it("refuses damaged files", async () => {
    const z = new ZipWriter();
    await z.add("a", new Blob(["hello"]));
    const file = z.finish("");
    await expect(readZip(file.slice(10))).rejects.toThrow("badAlbum");
    await expect(readZip(new Blob(["no"]))).rejects.toThrow("badAlbum");
  });
});

describe("Trailbook file", () => {
  const album = () => ({
    id: "old", title: "Rome", lang: "de", radius: 400, updated: 1,
    photos: [{ id: "a", kind: "image", name: "a.jpg", size: 5, w: 40, h: 30, t: 1000, off: 60, lat: 41, lon: 12 }, { id: "b", kind: "video", name: "b.mov", size: 5, w: 40, h: 30, utc: 5 }],
    stops: [{ id: "s", photoIds: ["a"], lat: 41, lon: 12, from: 1, to: 2, name: "Home", note: "n", look: { de: { name: "Rom", country: "Italien", highlights: [{ title: "T", text: "x", url: "https://de.wikipedia.org/wiki/T" }], lat: 41, lon: 12 } }, edited: {}, quiz: "off", quizTurn: 2 }],
  });
  it("keeps everything, under new ids", () => {
    const { album: a, from } = cleanAlbum(album());
    expect(a.id).not.toBe("old");
    expect(a).toMatchObject({ title: "Rome", lang: "de", radius: 400 });
    expect(a.photos.map((p) => from.get(p.id))).toEqual(["a", "b"]);
    expect(a.stops[0].photoIds).toEqual([a.photos[0].id]);
    const { id: _, photoIds: __, ...rest } = album().stops[0];
    expect(a.stops[0]).toMatchObject(rest);
    expect(a.photos[1]).toMatchObject({ kind: "video", utc: 5 });
  });
  it("lets nothing harmful through", () => {
    const bad = album() as any;
    bad.photos[0].id = '"><script>';
    bad.photos.push({ id: "c", w: "1", h: 1 }, { id: "b", w: 1, h: 1 }, null);
    bad.stops[0].photoIds = ["b", "b", "zzz", {}];
    bad.stops[0].look.de.highlights[0].url = "javascript:alert(1)";
    bad.stops.push({ photoIds: ["b"], lat: 1, lon: 1, from: 1, to: 1 }, { photoIds: [], lat: 999 });
    bad.photos[1].lat = bad.photos[1].lon = 10;
    const { album: a } = cleanAlbum(bad);
    expect(a.photos).toHaveLength(1);
    expect(a.photos[0].id).toMatch(/^[0-9a-f]{32}$/);
    expect(a.stops).toHaveLength(1);
    expect(a.stops[0].photoIds).toEqual([a.photos[0].id]);
    expect(a.stops[0].look.de!.highlights![0].url).toBe("");
    for (const x of [null, [], {}, { lang: "xx" }, "text"]) expect(() => cleanAlbum(x)).toThrow("badAlbum");
  });
});

describe("routes", () => {
  it("escape names and keep the order", async () => {
    const [g, k] = await Promise.all([gpx(story(3)).text(), kml(story(3)).text()]);
    for (const x of [g, k]) {
      expect(x).toContain("A &#60;b&#62; &#38; &#34;c&#34;<");
      expect(x).not.toContain("\u0007");
    }
    expect(g.match(/<rtept lat="([\d.]+)/g)).toHaveLength(3);
    expect(k).toContain("8.000000,47.000000 8.000000,47.100000 8.000000,47.200000");
  });
});

describe("map pictures", () => {
  it("place points where the map does", () => {
    expect(world(0, 0)).toEqual({ x: 0.5, y: 0.5 });
    const d = degrees(world(47.5, 19));
    expect(d.lat).toBeCloseTo(47.5, 8);
    expect(d.lon).toBeCloseTo(19, 8);
  });
  it("keep all stops clear of the edges, also across the date line", () => {
    const pts = line([{ lat: -17, lon: 178 }, { lat: -18, lon: -178 }, { lat: -16, lon: 179 }]);
    const v = frame(pts, 600, 400, { top: 20, right: 30, bottom: 100, left: 40 }, 14);
    for (const p of pts.map((p) => on(v, p))) {
      expect(p.x).toBeGreaterThan(39);
      expect(p.x).toBeLessThan(571);
      expect(p.y).toBeGreaterThan(19);
      expect(p.y).toBeLessThan(301);
    }
  });
});

describe("photo book", () => {
  const face = async (): Promise<Face> => ({ css: "", weight: 400, fonts: await Promise.all(["latin", "latin-ext"].map((x) => {
    const b = readFileSync(`node_modules/@fontsource/nunito-sans/files/nunito-sans-${x}-400-normal.woff`);
    return readFont(x, b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer);
  })) });
  it("finds a font for Hungarian and German, and leaves the rest to pictures", async () => {
    const f = await face();
    const r = runs(f, "Őrség, größer 🍕👩‍🚀", () => 500);
    expect(r.filter((x) => x.font).map((x) => x.text).join("")).toBe("Őrség, größer ");
    expect(r.filter((x) => !x.font).map((x) => x.text)).toEqual(["🍕👩‍🚀"]);
    expect(r.every((x) => x.width > 0)).toBe(true);
  });
  it("wraps lines and cuts endless words", () => {
    expect(wrap("aa bb cc\n\ndddddddd", 5, (s) => s.length)).toEqual(["aa bb", "cc", "", "ddddd", "ddd"]);
  });
  it("puts every photo into exactly one full-width row", () => {
    const a = Array.from({ length: 23 }, (_, i) => [1.5, 0.75, 1][i % 3]);
    const r = rows(a, 6, 500, 6);
    expect(r[0].from).toBe(0);
    r.slice(1).forEach((x, i) => expect(x.from).toBe(r[i].to));
    expect(r.at(-1)!.to).toBe(23);
    for (const x of r) expect(a.slice(x.from, x.to).reduce((s, k) => s + k * x.h, 0) + 6 * (x.to - x.from - 1)).toBeCloseTo(500);
  });
  it("points to every object at the right place", async () => {
    const pdf = new Pdf();
    const root = pdf.ref();
    await pdf.font((await face()).fonts[0]);
    pdf.put("<</Type/Catalog>>", undefined, root);
    const out = Buffer.from(await pdf.finish(root, root).arrayBuffer()).toString("latin1");
    const at = Number(/startxref\n(\d+)/.exec(out)![1]);
    const table = out.slice(at).split("\n").slice(3).filter((l) => l.endsWith(" n "));
    expect(table.length).toBeGreaterThan(4);
    table.forEach((l, i) => expect(out.slice(Number(l.slice(0, 10)))).toMatch(new RegExp(`^${i + 1} 0 obj`)));
  });
  it("reads the size of a JPEG", () => {
    expect(jpegSize(readFileSync("docs/stop.jpg"))).toMatchObject({ w: 1180, h: 820, parts: 3 });
  });
});

describe("video", () => {
  it("stays under a minute and shows long trips to the end", () => {
    for (const n of [1, 2, 5, 12, 40, 200]) {
      const { scenes, length } = script(story(n));
      expect(length).toBeLessThan(60);
      expect(scenes.length).toBeGreaterThan(0);
      expect(scenes.length).toBeLessThanOrEqual(12);
      expect(scenes.map((s) => s.stop)).toEqual([...new Set(scenes.map((s) => s.stop))].sort((a, b) => a - b));
      if (n > 12) expect(scenes.at(-1)!.stop).toBeGreaterThanOrEqual(Math.floor((n * 11) / 12));
    }
  });
  it("moves the camera from one view to the next", () => {
    const a = { x: 0.5, y: 0.4, scale: 1000, w: 10, h: 10 };
    const b = { x: 0.6, y: 0.3, scale: 64000, w: 10, h: 10 };
    expect(between(a, b, 0)).toEqual(a);
    const end = between(a, b, 1);
    for (const k of ["x", "y", "scale"] as const) expect(end[k]).toBeCloseTo(b[k], 6);
  });
  it("points to the first frame", async () => {
    const file = Buffer.from(await mp4({ w: 1080, h: 1920, fps: 30, codec: "avc1.640028", setup: new Uint8Array(4) }, [{ data: Uint8Array.of(9, 8, 7), key: true, at: 0 }, { data: Uint8Array.of(6), key: false, at: 1 }]).arrayBuffer());
    const at = file.indexOf("stco");
    const offset = file.readUInt32BE(at + 12);
    expect([...file.subarray(offset)]).toEqual([9, 8, 7, 6]);
    expect(file.toString("latin1", offset - 4, offset)).toBe("mdat");
  });
});
