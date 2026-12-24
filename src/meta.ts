import exifr from "exifr/dist/full.esm.mjs";
import type { Meta } from "./types";

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));

export function parseExifDate(s: unknown): number | undefined {
  const m = typeof s === "string" && /^(\d{4})[:-](\d\d)[:-](\d\d)[ T](\d\d):(\d\d):(\d\d)/.exec(s);
  if (!m || m[1] === "0000") return undefined;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  return Number.isNaN(t) ? undefined : t;
}
export function parseOffset(s: unknown): number | undefined {
  const m = typeof s === "string" && /^([+-])(\d\d):?(\d\d)/.exec(s);
  if (m) return (m[1] === "-" ? -1 : 1) * (+m[2] * 60 + +m[3]);
  return s === "Z" ? 0 : undefined;
}
export function goodPlace(lat: unknown, lon: unknown): { lat: number; lon: number } | undefined {
  if (typeof lat !== "number" || typeof lon !== "number" || !Number.isFinite(lat) || !Number.isFinite(lon)) return undefined;
  // Cameras without a fix write 0,0.
  if ((lat === 0 && lon === 0) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return undefined;
  return { lat, lon };
}

/** HEIC, HEIF and AVIF are boxes; recent iPhones list so many brands that common sniffers reject them. */
export function isHeif(b: Uint8Array) {
  if (b.length < 16 || ascii(b, 4, 4) !== "ftyp") return false;
  const len = new DataView(b.buffer, b.byteOffset).getUint32(0);
  for (let i = 8; i + 4 <= Math.min(len, b.length); i += i === 8 ? 8 : 4)
    if (/^(hei[cxms]|hev[cxms]|mif1|msf1)$/.test(ascii(b, i, 4))) return true;
  return false;
}

interface Box { type: string; start: number; end: number }
function boxes(v: DataView, start: number, end: number): Box[] {
  const out: Box[] = [];
  for (let p = start; p + 8 <= end; ) {
    let size = v.getUint32(p);
    let head = 8;
    if (size === 1 && p + 16 <= end) {
      size = Number(v.getBigUint64(p + 8));
      head = 16;
    } else if (size === 0) size = end - p;
    if (size < head) break;
    out.push({ type: String.fromCharCode(v.getUint8(p + 4), v.getUint8(p + 5), v.getUint8(p + 6), v.getUint8(p + 7)), start: p + head, end: Math.min(p + size, end) });
    p += size;
  }
  return out;
}

/** Finds the EXIF block of a HEIF file through its item tables. */
export function heifExif(b: Uint8Array): Uint8Array | undefined {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const meta = boxes(v, 0, b.length).find((x) => x.type === "meta");
  if (!meta) return undefined;
  const kids = boxes(v, meta.start + 4, meta.end);
  const iinf = kids.find((x) => x.type === "iinf");
  const iloc = kids.find((x) => x.type === "iloc");
  if (!iinf || !iloc) return undefined;
  let id = -1;
  for (const e of boxes(v, iinf.start + (v.getUint8(iinf.start) === 0 ? 6 : 8), iinf.end)) {
    const ver = v.getUint8(e.start);
    if (e.type !== "infe" || ver < 2) continue;
    const wide = ver >= 3 ? 4 : 2;
    if (ascii(b, e.start + 4 + wide + 2, 4) === "Exif") id = wide === 4 ? v.getUint32(e.start + 4) : v.getUint16(e.start + 4);
  }
  if (id < 0) return undefined;
  const ver = v.getUint8(iloc.start);
  let p = iloc.start + 4;
  const num = (n: number) => {
    const r = n === 0 ? 0 : n === 2 ? v.getUint16(p) : n === 4 ? v.getUint32(p) : Number(v.getBigUint64(p));
    p += n;
    return r;
  };
  const sizes = num(2);
  const [offN, lenN, baseN, idxN] = [sizes >> 12, (sizes >> 8) & 15, (sizes >> 4) & 15, ver ? sizes & 15 : 0];
  const count = num(ver < 2 ? 2 : 4);
  for (let i = 0; i < count; i++) {
    const item = num(ver < 2 ? 2 : 4);
    const method = ver ? num(2) & 15 : 0;
    p += 2;
    const base = num(baseN);
    const extents = num(2);
    for (let k = 0; k < extents; k++) {
      num(idxN);
      const off = base + num(offN);
      const len = num(lenN);
      if (item !== id) continue;
      const from = method === 1 ? (kids.find((x) => x.type === "idat")?.start ?? 0) + off : off;
      const skip = 4 + v.getUint32(from);
      return b.slice(from + skip, from + len);
    }
  }
  return undefined;
}

export function webpExif(b: Uint8Array): Uint8Array | undefined {
  if (ascii(b, 0, 4) !== "RIFF" || ascii(b, 8, 4) !== "WEBP") return undefined;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let p = 12; p + 8 <= b.length; ) {
    const len = v.getUint32(p + 4, true);
    if (ascii(b, p, 4) === "EXIF") {
      const at = ascii(b, p + 8, 4) === "Exif" ? 6 : 0;
      return b.slice(p + 8 + at, p + 8 + len);
    }
    p += 8 + len + (len & 1);
  }
  return undefined;
}

export async function imageMeta(b: Uint8Array): Promise<Meta> {
  const out: Meta = {};
  try {
    const block = isHeif(b) ? heifExif(b) : ascii(b, 0, 4) === "RIFF" ? webpExif(b) : b;
    if (!block) return out;
    const e = await exifr.parse(block, { tiff: true, exif: true, gps: true, reviveValues: false, xmp: false, icc: false, iptc: false });
    if (!e) return out;
    out.t = parseExifDate(e.DateTimeOriginal) ?? parseExifDate(e.CreateDate) ?? parseExifDate(e.ModifyDate);
    if (out.t !== undefined) out.off = parseOffset(e.OffsetTimeOriginal ?? e.OffsetTimeDigitized ?? e.OffsetTime);
    Object.assign(out, goodPlace(e.latitude, e.longitude));
  } catch {
    // A photo with damaged metadata is still a photo: it goes to the "place it yourself" tray.
  }
  return out;
}

/** Reads the index of an MP4 or MOV without loading the whole clip. WebM has no place to look. */
export async function videoMeta(file: Blob): Promise<Meta> {
  for (let p = 0; p + 8 < file.size; ) {
    const v = new DataView(await file.slice(p, p + 16).arrayBuffer());
    let size = v.getUint32(0);
    const type = String.fromCharCode(v.getUint8(4), v.getUint8(5), v.getUint8(6), v.getUint8(7));
    if (!/^[\w ]{4}$/.test(type)) return {};
    if (size === 1 && v.byteLength === 16) size = Number(v.getBigUint64(8));
    if (size === 0) size = file.size - p;
    if (size < 8) return {};
    if (type === "moov") return size > 40e6 ? {} : moovMeta(new Uint8Array(await file.slice(p, p + size).arrayBuffer()));
    p += size;
  }
  return {};
}
export function moovMeta(b: Uint8Array): Meta {
  const out: Meta = {};
  const text = new TextDecoder("latin1").decode(b);
  const at = text.indexOf("mvhd");
  if (at > 0) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const secs = b[at + 4] === 1 ? Number(v.getBigUint64(at + 8)) : v.getUint32(at + 8);
    // Seconds since 1904. Many encoders leave zero here.
    if (secs > 2082844800) out.utc = (secs - 2082844800) * 1000;
  }
  const place = /([+-]\d{2}\.\d+)([+-]\d{3}\.\d+)/.exec(text);
  if (place) Object.assign(out, goodPlace(+place[1], +place[2]));
  const when = /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d([+-]\d{4}|Z)/.exec(text);
  if (when) {
    out.t = parseExifDate(when[0]);
    out.off = parseOffset(when[1]);
    delete out.utc;
  }
  return out;
}
