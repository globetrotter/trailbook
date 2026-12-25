import { type Font, deflate } from "./font";

// Just enough PDF for a photo book: pages, JPEG photos, embedded fonts and links.
// Photos are kept as Blobs, so a thick book doesn't have to fit into memory.

const latin = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const hex = (n: number, digits = 4) => n.toString(16).padStart(digits, "0");
const utf16 = (s: string) => Array.from({ length: s.length }, (_, i) => hex(s.charCodeAt(i))).join("");
export const words = (s: string) => `<feff${utf16(s)}>`;
export const num = (n: number) => String(+n.toFixed(3));

export class Pdf {
  private parts: BlobPart[] = [];
  private size = 0;
  private at: number[] = [];

  constructor() {
    // The odd bytes tell mail programs that this isn't plain text.
    this.write(Uint8Array.from([...latin("%PDF-1.7\n%"), 0xe2, 0xe3, 0xcf, 0xd3, 10]));
  }
  private write(x: string | Uint8Array<ArrayBuffer> | Blob) {
    const p = typeof x === "string" ? latin(x) : x;
    this.parts.push(p);
    this.size += p instanceof Blob ? p.size : p.length;
  }
  /** Reserves a number for an object that is written later. */
  ref() {
    return this.at.push(-1);
  }
  put(dict: string, data?: Uint8Array<ArrayBuffer> | Blob, id = this.ref()) {
    this.at[id - 1] = this.size;
    if (data) {
      this.write(`${id} 0 obj\n<<${dict}/Length ${data instanceof Blob ? data.size : data.length}>>\nstream\n`);
      this.write(data);
      this.write("\nendstream\nendobj\n");
    } else this.write(`${id} 0 obj\n${dict}\nendobj\n`);
    return id;
  }
  async packed(dict: string, data: Uint8Array<ArrayBuffer>, id?: number) {
    return this.put(`${dict}/Filter/FlateDecode`, await deflate(data), id);
  }

  async jpeg(b: Blob, id?: number) {
    const { w, h, parts } = jpegSize(new Uint8Array(await b.arrayBuffer()));
    return this.put(`/Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/${parts === 1 ? "DeviceGray" : "DeviceRGB"}/BitsPerComponent 8/Filter/DCTDecode`, b, id);
  }
  /** A small picture with transparency. */
  async pixels(d: ImageData, id?: number) {
    const n = d.width * d.height;
    const rgb = new Uint8Array(n * 3);
    const alpha = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      rgb.set(d.data.subarray(i * 4, i * 4 + 3), i * 3);
      alpha[i] = d.data[i * 4 + 3];
    }
    const size = `/Type/XObject/Subtype/Image/Width ${d.width}/Height ${d.height}/BitsPerComponent 8`;
    const mask = await this.packed(`${size}/ColorSpace/DeviceGray`, alpha);
    return this.packed(`${size}/ColorSpace/DeviceRGB/SMask ${mask} 0 R`, rgb, id);
  }

  async font(f: Font, id?: number) {
    const file = await this.packed(`/Length1 ${f.file.length}`, f.file);
    const [top, bottom] = [num(f.ascent), num(f.descent)];
    const about = this.put(`<</Type/FontDescriptor/FontName/${f.name}/Flags 4/FontBBox[${f.box.map(num).join(" ")}]/ItalicAngle 0/Ascent ${top}/Descent ${bottom}/CapHeight 700/StemV 80/FontFile2 ${file} 0 R>>`);
    const inner = this.put(`<</Type/Font/Subtype/CIDFontType2/BaseFont/${f.name}/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/FontDescriptor ${about} 0 R/CIDToGIDMap/Identity/W[0[${f.widths.map(num).join(" ")}]]>>`);
    // Says which letter each glyph stands for, for search and copying.
    const back = new Map([...f.glyphs].reverse().map(([c, g]) => [g, c]));
    const pairs = [...back].map(([g, c]) => `<${hex(g)}><${hex(c)}>`);
    let map = "/CIDInit/ProcSet findresource begin 12 dict begin begincmap/CMapName/T def/CMapType 2 def 1 begincodespacerange<0000><ffff>endcodespacerange\n";
    for (let i = 0; i < pairs.length; i += 100) map += `${Math.min(100, pairs.length - i)} beginbfchar\n${pairs.slice(i, i + 100).join("\n")}\nendbfchar\n`;
    const names = await this.packed("", latin(`${map}endcmap CMapName currentdict/CMap defineresource pop end end`));
    return this.put(`<</Type/Font/Subtype/Type0/BaseFont/${f.name}/Encoding/Identity-H/DescendantFonts[${inner} 0 R]/ToUnicode ${names} 0 R>>`, undefined, id);
  }

  finish(root: number, info: number): Blob {
    const start = this.size;
    this.write(`xref\n0 ${this.at.length + 1}\n0000000000 65535 f \n${this.at.map((a) => `${String(a).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<</Size ${this.at.length + 1}/Root ${root} 0 R/Info ${info} 0 R>>\nstartxref\n${start}\n%%EOF\n`);
    return new Blob(this.parts, { type: "application/pdf" });
  }
}

export function jpegSize(b: Uint8Array) {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) break;
    const m = b[i + 1];
    if (m === 0xff) {
      i++;
      continue;
    }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8], parts: b[i + 9] };
    i += 2 + ((b[i + 2] << 8) | b[i + 3]);
  }
  throw new Error("jpeg");
}
