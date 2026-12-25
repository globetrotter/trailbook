import nunito from "@fontsource/nunito-sans/files/nunito-sans-latin-400-normal.woff?url";
import nunitoBold from "@fontsource/nunito-sans/files/nunito-sans-latin-800-normal.woff?url";
import nunitoBoldExt from "@fontsource/nunito-sans/files/nunito-sans-latin-ext-800-normal.woff?url";
import nunitoExt from "@fontsource/nunito-sans/files/nunito-sans-latin-ext-400-normal.woff?url";
import yeseva from "@fontsource/yeseva-one/files/yeseva-one-latin-400-normal.woff?url";
import yesevaExt from "@fontsource/yeseva-one/files/yeseva-one-latin-ext-400-normal.woff?url";
import { getMedia } from "../db";
import { plural, translator } from "../i18n";
import { PARALLEL, shrink } from "../media";
import { madeWith, siteAddress } from "../share";
import type { Story, StoryPhoto } from "../types";
import { type Face, type Font, readFont, runs, wrap } from "./font";
import { type Box, CREAM, INK, ROUTE, TOMATO, crop, fill, spread, textOn } from "./look";
import { Pdf, num, words } from "./pdf";
import { CREDIT_TEXT, LAND, Painter, frame, line, on } from "./still";

// The photo book: A4, upright. Cover, map with the list of stops, then every stop from a new page on.

const W = 595.28;
const H = 841.89;
const M = 42;
const IN = W - 2 * M;
const BOTTOM = H - 52;
const GAP = 6;

/** Splits photos into full-width rows of similar height, in order. Gives the height of each row. */
export function rows(aspects: number[], k: number, width: number, gap: number): { from: number; to: number; h: number }[] {
  const total = aspects.reduce((a, b) => a + b, 0);
  const groups = Array.from({ length: k }, (): number[] => []);
  let sum = 0;
  aspects.forEach((a, i) => {
    groups[Math.min(k - 1, Math.floor(((sum + a / 2) / total) * k))].push(i);
    sum += a;
  });
  return groups.filter((g) => g.length).map((g) => ({ from: g[0], to: g.at(-1)! + 1, h: (width - gap * (g.length - 1)) / g.reduce((a, i) => a + aspects[i], 0) }));
}
const tall = (r: { h: number }[], gap: number) => r.reduce((a, x) => a + x.h + gap, -gap);

type Images = Map<string, { p: StoryPhoto; edge: number; ref: number }>;
class Page {
  ops: string[] = [];
  names = new Map<string, number>();
  links: string[] = [];
  constructor(readonly ref: number) {}
}

export async function makeBook(story: Story, progress: (n: number, total: number) => void, signal?: AbortSignal): Promise<Blob> {
  const t = translator(story.lang);
  const pdf = new Pdf();
  const load = async (name: string, url: string) => readFont(name, await (await fetch(url)).arrayBuffer());
  const [ti, tiX, te, teX, bo, boX] = await Promise.all([
    load("TBAAAA+YesevaOne", yeseva), load("TBAAAB+YesevaOne", yesevaExt),
    load("TBAAAC+NunitoSans", nunito), load("TBAAAD+NunitoSans", nunitoExt),
    load("TBAAAE+NunitoSans-ExtraBold", nunitoBold), load("TBAAAF+NunitoSans-ExtraBold", nunitoBoldExt),
  ]);
  const TITLE: Face = { fonts: [ti, tiX], css: `"Yeseva One", serif`, weight: 400 };
  const TEXT: Face = { fonts: [te, teX], css: `"Nunito Sans", sans-serif`, weight: 400 };
  const BOLD: Face = { fonts: [bo, boX], css: `"Nunito Sans", sans-serif`, weight: 800 };

  const pen = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  const measure = (s: string, face: Face) => {
    pen.font = `${face.weight} 100px ${face.css}`;
    return pen.measureText(s).width * 10;
  };
  const known = new Map<string, number>();
  const width = (face: Face, size: number) => (s: string) => {
    const key = `${face.weight}${face.css}|${s}`;
    let w = known.get(key);
    if (w === undefined) known.set(key, (w = runs(face, s, measure).reduce((a, r) => a + r.width, 0)));
    return (w * size) / 1000;
  };

  // ----- Drawing -----
  const pages: Page[] = [];
  const tree = pdf.ref();
  const add = () => {
    const p = new Page(pdf.ref());
    pages.push(p);
    return p;
  };
  const rgb = (c: string) => [1, 3, 5].map((i) => num(Number.parseInt(c.slice(i, i + 2), 16) / 255)).join(" ");
  const box = (pg: Page, x: number, y: number, w: number, h: number, c: string) => pg.ops.push(`${rgb(c)} rg ${num(x)} ${num(H - y - h)} ${num(w)} ${num(h)} re f`);
  const disc = (pg: Page, x: number, y: number, r: number, c: string, edge?: string) => {
    const k = r * 0.5523;
    const [cx, cy] = [x, H - y];
    const p = (dx: number, dy: number) => `${num(cx + dx)} ${num(cy + dy)}`;
    pg.ops.push(`${rgb(c)} rg ${edge ? `${rgb(edge)} RG ${num(r / 6)} w ` : ""}${p(r, 0)} m ${p(r, k)} ${p(k, r)} ${p(0, r)} c ${p(-k, r)} ${p(-r, k)} ${p(-r, 0)} c ${p(-r, -k)} ${p(-k, -r)} ${p(0, -r)} c ${p(k, -r)} ${p(r, -k)} ${p(r, 0)} c ${edge ? "b" : "f"}`);
  };
  const usedFonts = new Map<Font, number>();
  const drawn = new Map<string, { text: string; css: string; colour: string; ref: number }>();
  const write = (pg: Page, face: Face, size: number, x: number, base: number, s: string, colour: string) => {
    for (const r of runs(face, s, measure)) {
      const w = (r.width * size) / 1000;
      if (r.font) {
        if (!usedFonts.has(r.font)) usedFonts.set(r.font, pdf.ref());
        const f = r.font;
        pg.names.set(`F${usedFonts.get(f)}`, usedFonts.get(f)!);
        pg.ops.push(`BT ${rgb(colour)} rg /F${usedFonts.get(f)} ${num(size)} Tf ${num(x)} ${num(H - base)} Td <${r.glyphs.map((g) => g.toString(16).padStart(4, "0")).join("")}> Tj ET`);
      } else if (r.text.trim()) {
        const css = `${face.weight} 64px ${face.css}`;
        const key = `${r.text}|${css}|${colour}`;
        if (!drawn.has(key)) drawn.set(key, { text: r.text, css, colour, ref: pdf.ref() });
        const { ref } = drawn.get(key)!;
        pg.names.set(`X${ref}`, ref);
        // The picture is 1.5 times the text height, with the baseline at two thirds.
        pg.ops.push(`q ${num(w)} 0 0 ${num(size * 1.5)} ${num(x)} ${num(H - base - size * 0.5)} cm /X${ref} Do Q`);
      }
      x += w;
    }
  };
  const link = (pg: Page, x: number, y: number, w: number, h: number, to: string) => pg.links.push(`<</Type/Annot/Subtype/Link/Border[0 0 0]/Rect[${num(x)} ${num(H - y - h)} ${num(x + w)} ${num(H - y)}]${to}>>`);
  const web = (url: string) => `/A<</S/URI/URI<${Array.from(new TextEncoder().encode(new URL(url).href), (b) => b.toString(16).padStart(2, "0")).join("")}>>>`;
  const images: Images = new Map();
  const photo = (pg: Page, p: StoryPhoto, b: Box) => {
    const c = crop(p.w, p.h, b);
    // 220 dots per inch is sharp in print. The stored photos have at most 2,000 pixels.
    const edge = Math.min(2000, Math.ceil(((b.w / 72) * 220 * Math.max(p.w, p.h)) / c.w));
    const had = images.get(p.id);
    const img = had ?? { p, edge, ref: pdf.ref() };
    img.edge = Math.max(img.edge, edge);
    images.set(p.id, img);
    pg.names.set(`X${img.ref}`, img.ref);
    const k = b.w / c.w;
    pg.ops.push(`q ${num(b.x)} ${num(H - b.y - b.h)} ${num(b.w)} ${num(b.h)} re W n ${num(p.w * k)} 0 0 ${num(p.h * k)} ${num(b.x - c.x * k)} ${num(H - b.y + c.y * k - p.h * k)} cm /X${img.ref} Do Q`);
  };
  /** The largest size at which a title keeps to a number of lines. */
  const fitTitle = (s: string, most: number, least: number, max: number, count: number) => {
    let size = most;
    while (size > least && (wrap(s, max, width(TITLE, size)).length > count || s.split(/\s+/).some((x) => width(TITLE, size)(x) > max))) size -= 1;
    const all = wrap(s, max, width(TITLE, size));
    return { size, lines: all };
  };

  // ----- Cover -----
  const all = story.stops.flatMap((s) => s.photos);
  const cover = add();
  const still = all.filter((p) => p.kind === "image");
  const picks = spread(still.length ? still : all, 3);
  const title = fitTitle(story.title, 58, 26, W - 2 * M, 3);
  const facts = [story.dates, plural(t, "stops1", "stopsN", story.stops.length), plural(t, "photos1", "photosN", all.length)].filter(Boolean).join(" · ");
  const factLines = wrap(facts, IN, width(BOLD, 14));
  const band = Math.min(H * 0.6, 62 + title.lines.length * title.size * 1.12 + factLines.length * 20 + 44);
  box(cover, 0, 0, W, H, TOMATO);
  const top = H - band;
  if (picks.length === 3) {
    const side = W * 0.36;
    photo(cover, picks[0], { x: 0, y: 0, w: W - side - GAP, h: top });
    photo(cover, picks[1], { x: W - side, y: 0, w: side, h: (top - GAP) / 2 });
    photo(cover, picks[2], { x: W - side, y: (top + GAP) / 2, w: side, h: (top - GAP) / 2 });
  } else picks.forEach((p, i) => photo(cover, p, { x: 0, y: (i * top) / picks.length, w: W, h: top / picks.length }));
  let y = top + 52 + title.size * 0.6;
  for (const l of title.lines) {
    write(cover, TITLE, title.size, M, y, l, "#ffffff");
    y += title.size * 1.12;
  }
  y += 14 - title.size * 0.35;
  for (const l of factLines) {
    write(cover, BOLD, 14, M, y, l, "#ffffff");
    y += 20;
  }

  // ----- Map and list of stops -----
  // A short list leaves more room for the map.
  const MAP = Math.max(440, Math.min(600, BOTTOM - 40 - Math.ceil(Math.max(4, story.stops.length) / 2) * 30));
  const mapPage = add();
  const PER = { first: 2 * Math.floor((BOTTOM - MAP - 24) / 30), more: 2 * Math.floor((BOTTOM - M - 10) / 30) };
  const extra = Math.max(0, Math.ceil((story.stops.length - PER.first) / PER.more));
  const lists = [mapPage, ...Array.from({ length: extra }, add)];

  // ----- Stops -----
  const starts: number[] = [];
  story.stops.forEach((s, i) => {
    signal?.throwIfAborted();
    let pg = add();
    starts.push(pages.length - 1);
    const [ground, ink] = [fill(i), textOn(i)];
    const n = String(i + 1);
    const room = width(TITLE, 62)(n) + 20;
    const name = fitTitle(s.name, 32, 18, IN - room, 2);
    const when = [s.country, s.dates].filter(Boolean).join(" · ");
    const whenLines = wrap(when, IN - room, width(BOLD, 12)).filter(Boolean);
    const inner = name.lines.length * name.size * 1.12 + whenLines.length * 17;
    const head = Math.max(110, inner + 52);
    box(pg, 0, 0, W, head, ground);
    write(pg, TITLE, 62, M, head / 2 + 22, n, ink);
    let y = (head - inner) / 2 + name.size * 0.86;
    for (const l of name.lines) {
      write(pg, TITLE, name.size, M + room, y, l, ink);
      y += name.size * 1.12;
    }
    y += 14 - name.size * 0.86;
    for (const l of whenLines) {
      write(pg, BOLD, 12, M + room, y, l, ink);
      y += 17;
    }
    y = head + 26;
    const turn = () => {
      pg = add();
      y = M;
    };
    const flow = (face: Face, size: number, lead: number, s: string, x = M, max = IN) => {
      for (const l of wrap(s, max, width(face, size))) {
        if (y + lead > BOTTOM) turn();
        write(pg, face, size, x, y + size, l, INK);
        y += lead;
      }
    };
    if (s.note.trim()) {
      flow(TEXT, 12, 18.5, s.note.trim(), M, Math.min(IN, 440));
      y += 16;
    }

    // Sights nearby stand below the photos.
    const seen = s.highlights.filter((x) => x.title.trim() || x.text.trim());
    const wiki = (u: string) => /^https:\/\/[a-z-]+\.wikipedia\.org\//.test(u);
    const texts = seen.map((x) => ({ ...x, lines: x.text.trim() ? wrap(x.text.trim(), IN, width(TEXT, 10.5)) : [] }));
    const nearby = texts.length ? 20 + 26 + texts.reduce((a, x) => a + 17 + x.lines.length * 15 + (wiki(x.url) ? 14 : 0) + 10, 0) : 0;

    const aspects = s.photos.map((p) => Math.max(0.4, Math.min(3, p.w / p.h)));
    const place = (r: ReturnType<typeof rows>[number], h: number) => {
      const wide = aspects.slice(r.from, r.to).reduce((a, b) => a + b, 0);
      // Full width, unless that would be taller than allowed.
      const k = Math.min(1, (h * 1.25) / r.h);
      const free = (IN - GAP * (r.to - r.from - 1)) * k;
      let x = M;
      for (let j = r.from; j < r.to; j++) {
        const w = (free * aspects[j]) / wide;
        photo(pg, s.photos[j], { x, y, w, h });
        x += w + GAP;
      }
      y += h + GAP;
    };
    const free = BOTTOM - y - nearby;
    let one: ReturnType<typeof rows> | undefined;
    for (let k = 1; k <= Math.min(s.photos.length, 8); k++) {
      const r = rows(aspects, k, IN, GAP);
      if (r.length < k) continue;
      // The fewest rows give the biggest page; more rows are bigger photos as long as they fit.
      if (tall(r, GAP) <= free * 1.1 && Math.min(...r.map((x) => x.h)) >= 105) one = r;
    }
    if (!one && s.photos.length <= 3 && free > 220) one = rows(aspects, 1, IN, GAP);
    if (one) {
      const grow = Math.min(1.25, (free - GAP * (one.length - 1)) / one.reduce((a, r) => a + r.h, 0));
      for (const r of one) place(r, r.h * grow);
    } else {
      const sum = aspects.reduce((a, b) => a + b, 0);
      const list = rows(aspects, Math.max(1, Math.round((sum * 190) / IN)), IN, GAP);
      const most = BOTTOM - M;
      for (let k = 0; k < list.length; ) {
        if (y + Math.min(list[k].h, most) * 0.9 > BOTTOM) turn();
        // As many rows as fit, stretched a little to fill the page.
        let h = 0;
        let to = k;
        while (to < list.length && y + h + list[to].h * 0.95 <= BOTTOM) h += list[to++].h + GAP;
        if (to === k) h = list[to++].h + GAP;
        const real = h - GAP * (to - k);
        const space = BOTTOM - y - GAP * (to - k - 1);
        const grow = to < list.length || real > space ? Math.min(1.12, space / real) : 1;
        for (; k < to; k++) place(list[k], list[k].h * grow);
      }
    }
    if (texts.length) {
      if (y + Math.min(nearby, 140) > BOTTOM) turn();
      else y += 14;
      flow(TITLE, 16, 28, t("nearby"));
      for (const x of texts) {
        if (y + 17 + Math.min(3, x.lines.length) * 15 > BOTTOM) turn();
        if (x.title.trim()) flow(BOLD, 11.5, 17, x.title.trim());
        for (const l of x.lines) {
          if (y + 15 > BOTTOM) turn();
          write(pg, TEXT, 10.5, M, y + 10.5, l, INK);
          y += 15;
        }
        if (wiki(x.url)) {
          if (y + 14 > BOTTOM) turn();
          write(pg, BOLD, 9, M, y + 9, "Wikipedia", TOMATO);
          link(pg, M, y, width(BOLD, 9)("Wikipedia"), 12, web(x.url));
          y += 14;
        }
        y += 10;
      }
    }
  });

  // Now that the page numbers are known, the list of stops can be written.
  story.stops.forEach((s, i) => {
    const late = i - PER.first;
    const at = late < 0 ? 0 : 1 + Math.floor(late / PER.more);
    const pg = lists[at];
    const count = late < 0 ? Math.min(PER.first, story.stops.length) : Math.min(PER.more, story.stops.length - PER.first - (at - 1) * PER.more);
    const k = late < 0 ? i : late % PER.more;
    const down = Math.max(Math.ceil(count / 2), Math.min(count, 4));
    const col = (IN - 24) / 2;
    const x = M + Math.floor(k / down) * (col + 24);
    const y = (at ? M + 10 : MAP + 24) + (k % down) * 30;
    disc(pg, x + 9, y + 9, 9, fill(i));
    const n = String(i + 1);
    const small = n.length > 2 ? 7 : 9;
    write(pg, BOLD, small, x + 9 - width(BOLD, small)(n) / 2, y + 9 + small * 0.35, n, textOn(i));
    const page = String(starts[i] + 1);
    const pw = width(BOLD, 11)(page);
    let name = s.name;
    const max = col - 34 - pw;
    if (width(TEXT, 11)(name) > max) {
      while (name && width(TEXT, 11)(`${name}…`) > max) name = [...name].slice(0, -1).join("");
      name = `${name.trimEnd()}…`;
    }
    write(pg, TEXT, 11, x + 25, y + 13, name, INK);
    write(pg, BOLD, 11, x + col - pw, y + 13, page, INK);
    link(pg, x, y - 4, col, 26, `/Dest[${pages[starts[i]].ref} 0 R/Fit]`);
  });

  // ----- Map -----
  const pts = line(story.stops);
  const view = frame(pts, W, MAP, { top: 40, right: 40, bottom: 48, left: 40 }, 14);
  const painter = new Painter(story.lang);
  const map = await painter.paint(view, 3).finally(() => painter.close());
  signal?.throwIfAborted();
  if (map) {
    const blob = await new Promise<Blob | null>((ok) => map.toBlob(ok, "image/jpeg", 0.88));
    if (blob) {
      const ref = await pdf.jpeg(blob);
      mapPage.names.set(`X${ref}`, ref);
      mapPage.ops.push(`q ${num(W)} 0 0 ${num(MAP)} 0 ${num(H - MAP)} cm /X${ref} Do Q`);
    }
  } else box(mapPage, 0, 0, W, MAP, LAND);
  const path = pts.map((p) => on(view, p));
  const route = path.map((p, i) => `${num(p.x)} ${num(H - p.y)} ${i ? "l" : "m"}`).join(" ");
  if (path.length > 1) mapPage.ops.push(`q 1 J 1 j ${rgb(CREAM)} RG 6 w ${route} S ${rgb(ROUTE)} RG 3 w [0.01 6.5] 0 d ${route} S Q`);
  const r = story.stops.length > 60 ? 6 : story.stops.length > 25 ? 8 : 11;
  // The first stops lie on top where pins overlap.
  path.map((p, i) => [p, i] as const).reverse().forEach(([p, i]) => {
    disc(mapPage, p.x, p.y, r, fill(i), CREAM);
    const n = String(i + 1);
    const size = n.length > 2 ? r * 0.75 : r;
    write(mapPage, BOLD, size, p.x - width(BOLD, size)(n) / 2, p.y + size * 0.35, n, textOn(i));
  });
  if (map) {
    const w = width(TEXT, 7)(CREDIT_TEXT);
    box(mapPage, W - w - 12, MAP - 14, w + 12, 14, CREAM);
    write(mapPage, TEXT, 7, W - w - 6, MAP - 4.5, CREDIT_TEXT, INK);
  }

  // ----- Small print on every page but the cover -----
  pages.forEach((pg, i) => {
    if (!i) return;
    const n = String(i + 1);
    write(pg, BOLD, 9, W - M - width(BOLD, 9)(n), H - 26, n, INK);
    const made = i === 1 ? [madeWith(t), story.stops.some((s) => s.highlights.some((x) => /wikipedia\.org\//.test(x.url))) && `${t("nearby")}: Wikipedia, CC BY-SA 4.0`].filter(Boolean).join(" · ") : wrap(story.title, IN - 60, width(TEXT, 9))[0];
    write(pg, TEXT, 9, M, H - 26, made, INK);
    if (i === 1) link(pg, M, H - 38, width(TEXT, 9)(madeWith(t)), 18, web(siteAddress()));
  });

  // ----- Photos -----
  const queue = [...images.values()];
  let done = 0;
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let img = queue.shift(); img; img = queue.shift()) {
      signal?.throwIfAborted();
      const src = await getMedia(img.p.id, "l");
      if (!src) throw new Error("missing photo");
      const { ref } = img;
      const jpeg = await shrink(src, img.edge, 0.84);
      await pdf.jpeg(jpeg, ref);
      progress(++done, images.size);
    }
  }));

  // ----- Everything else the pages point to -----
  for (const d of drawn.values()) {
    const scale = 64;
    pen.font = d.css;
    const w = Math.max(1, Math.min(4000, Math.ceil(pen.measureText(d.text).width)));
    pen.canvas.width = w;
    pen.canvas.height = scale * 1.5;
    pen.font = d.css;
    pen.fillStyle = d.colour;
    pen.fillText(d.text, 0, scale);
    await pdf.pixels(pen.getImageData(0, 0, w, scale * 1.5), d.ref);
  }
  for (const [f, ref] of usedFonts) await pdf.font(f, ref);
  for (const pg of pages) {
    const content = await pdf.packed("", new TextEncoder().encode(pg.ops.join("\n")));
    const res = (kind: string) => [...pg.names].filter(([k]) => k[0] === kind).map(([k, ref]) => `/${k} ${ref} 0 R`).join("");
    pdf.put(`<</Type/Page/Parent ${tree} 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</Font<<${res("F")}>>/XObject<<${res("X")}>>>>/Contents ${content} 0 R/Annots[${pg.links.join("")}]>>`, undefined, pg.ref);
  }
  pdf.put(`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((p) => `${p.ref} 0 R`).join(" ")}]>>`, undefined, tree);
  const root = pdf.put(`<</Type/Catalog/Pages ${tree} 0 R/Lang(${story.lang})/ViewerPreferences<</DisplayDocTitle true>>>>`);
  return pdf.finish(root, pdf.put(`<</Title${words(story.title)}/Producer(Trailbook)>>`));
}
