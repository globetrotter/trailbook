// Reads the app's web fonts, so that text in the PDF stays text: sharp, searchable and small.

export interface Font {
  name: string;
  /** The font as a plain TrueType file. */
  file: Uint8Array<ArrayBuffer>;
  glyphs: Map<number, number>;
  /** Advance widths by glyph, in thousandths of the font size. */
  widths: number[];
  ascent: number;
  descent: number;
  box: number[];
}

export const inflate = (b: Uint8Array<ArrayBuffer>) => through(b, new DecompressionStream("deflate"));
export const deflate = (b: Uint8Array<ArrayBuffer>) => through(b, new CompressionStream("deflate"));
async function through(b: Uint8Array<ArrayBuffer>, s: CompressionStream | DecompressionStream) {
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(s)).arrayBuffer());
}

/** WOFF is a TrueType font with each table compressed. */
export async function readFont(name: string, woff: ArrayBuffer): Promise<Font> {
  const v = new DataView(woff);
  if (v.getUint32(0) !== 0x774f4646 || v.getUint32(4) !== 0x00010000) throw new Error("font");
  const n = v.getUint16(12);
  const tables = await Promise.all(
    Array.from({ length: n }, async (_, i) => {
      const [tag, offset, packed, size, sum] = [0, 4, 8, 12, 16].map((o) => v.getUint32(44 + i * 20 + o));
      const raw = new Uint8Array(woff.slice(offset, offset + packed));
      return { tag, sum, data: packed < size ? await inflate(raw) : raw };
    }),
  );
  const pad = (x: number) => (x + 3) & ~3;
  const file = new Uint8Array(12 + 16 * n + tables.reduce((a, t) => a + pad(t.data.length), 0));
  const out = new DataView(file.buffer);
  const log = Math.floor(Math.log2(n));
  out.setUint32(0, 0x00010000);
  [n, 16 << log, log, n * 16 - (16 << log)].forEach((x, i) => out.setUint16(4 + i * 2, x));
  let at = 12 + 16 * n;
  tables.forEach((t, i) => {
    [t.tag, t.sum, at, t.data.length].forEach((x, k) => out.setUint32(12 + i * 16 + k * 4, x));
    file.set(t.data, at);
    at += pad(t.data.length);
  });

  const table = (tag: string) => {
    const code = [...tag].reduce((a, c) => a * 256 + c.charCodeAt(0), 0);
    const d = tables.find((t) => t.tag === code)?.data;
    if (!d) throw new Error("font");
    return new DataView(d.buffer, d.byteOffset, d.byteLength);
  };
  const [head, hhea, hmtx, maxp, cmap] = ["head", "hhea", "hmtx", "maxp", "cmap"].map(table);
  const k = 1000 / head.getUint16(18);
  const long = hhea.getUint16(34);
  const widths = Array.from({ length: maxp.getUint16(4) }, (_, g) => hmtx.getUint16(Math.min(g, long - 1) * 4) * k);

  const glyphs = new Map<number, number>();
  for (let i = 0; i < cmap.getUint16(2); i++) {
    const s = cmap.getUint32(4 + i * 8 + 4);
    if (cmap.getUint16(s) !== 4) continue;
    const segs = cmap.getUint16(s + 6) / 2;
    for (let j = 0; j < segs; j++) {
      const end = cmap.getUint16(s + 14 + j * 2);
      const start = cmap.getUint16(s + 16 + (segs + j) * 2);
      const delta = cmap.getUint16(s + 16 + (2 * segs + j) * 2);
      const slot = s + 16 + (3 * segs + j) * 2;
      const range = cmap.getUint16(slot);
      for (let c = start; c <= end && c < 0xffff; c++) {
        const g = range ? cmap.getUint16(slot + range + (c - start) * 2) : c;
        const id = range && !g ? 0 : (g + delta) & 0xffff;
        if (id) glyphs.set(c, id);
      }
    }
  }
  return { name, file, glyphs, widths, ascent: hhea.getInt16(4) * k, descent: hhea.getInt16(6) * k, box: [36, 38, 40, 42].map((o) => head.getInt16(o) * k) };
}

/** Fonts that complete each other, such as the basic Latin letters and the Hungarian ones. */
export interface Face { fonts: Font[]; css: string; weight: number }
export interface Run { font?: Font; text: string; glyphs: number[]; width: number }

/** Splits text by the font that has the letters. A run without a font, such as an emoji, has to be drawn as a picture. */
export function runs(face: Face, text: string, measure: (text: string, face: Face) => number): Run[] {
  const out: Run[] = [];
  for (const ch of text.normalize("NFC")) {
    const code = ch.codePointAt(0)!;
    const last = out.at(-1);
    // Marks and joiners belong to the character before them.
    if (last && !last.font && /[\p{M}\u200d\ufe0f\u{1f3fb}-\u{1f3ff}]/u.test(ch)) {
      last.text += ch;
      continue;
    }
    if (/[\p{Cc}\u200b-\u200f\ufe0e\ufe0f\ufeff]/u.test(ch)) continue;
    const font = last?.font?.glyphs.has(code) ? last.font : face.fonts.find((f) => f.glyphs.has(code));
    const run = last && last.font === font ? last : { font, text: "", glyphs: [], width: 0 };
    if (run !== last) out.push(run);
    run.text += ch;
    if (font) {
      const g = font.glyphs.get(code)!;
      run.glyphs.push(g);
      run.width += font.widths[g];
    }
  }
  for (const r of out) if (!r.font) r.width = measure(r.text, face);
  return out;
}

/** Breaks text into lines. Words longer than a line are cut. */
export function wrap(text: string, max: number, width: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.replace(/\r\n?/g, "\n").replace(/\t/g, " ").split("\n")) {
    let now = "";
    for (let word of para.split(/ +/)) {
      const longer = now ? `${now} ${word}` : word;
      if (width(longer) <= max) {
        now = longer;
        continue;
      }
      if (now) out.push(now);
      while (width(word) > max && [...word].length > 1) {
        const letters = [...word];
        let n = letters.length - 1;
        while (n > 1 && width(letters.slice(0, n).join("")) > max) n--;
        out.push(letters.slice(0, n).join(""));
        word = letters.slice(n).join("");
      }
      now = word;
    }
    out.push(now);
  }
  return out;
}
