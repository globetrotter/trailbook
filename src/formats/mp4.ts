// Puts encoded video frames into an MP4 file with one silent track, ready to play before it has loaded completely.

export interface Frame { data: Uint8Array<ArrayBuffer>; key: boolean; /** When it is shown, in frames. */ at: number }
export interface Track { w: number; h: number; fps: number; codec: string; /** What the encoder says a player must know. */ setup?: Uint8Array<ArrayBuffer>; colour?: VideoColorSpaceInit }

const u8 = (...n: number[]) => Uint8Array.from(n);
const u16 = (...n: number[]) => Uint8Array.from(n.flatMap((x) => [x >> 8, x & 255]));
function u32(...n: number[]) {
  const v = new DataView(new ArrayBuffer(n.length * 4));
  n.forEach((x, i) => v.setUint32(i * 4, x));
  return new Uint8Array(v.buffer);
}
const text = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
function join(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
const box = (name: string, ...parts: Uint8Array[]) => {
  const body = join(parts);
  return join([u32(body.length + 8), text(name), body]);
};
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

/** Runs of equal values, as MP4 tables store them. */
function packed(list: number[]) {
  const out: [n: number, value: number][] = [];
  for (const x of list) out.at(-1)?.[1] === x ? out.at(-1)![0]++ : out.push([1, x]);
  return out;
}

export function mp4(track: Track, frames: Frame[]): Blob {
  const { w, h, fps, codec, setup, colour } = track;
  const TICK = 512;
  const scale = fps * TICK;
  const length = frames.length * TICK;
  const ms = Math.round((frames.length / fps) * 1000);

  const vp9 = codec.startsWith("vp09");
  const [, profile, level, depth] = codec.split(".").map(Number);
  const config = vp9 ? box("vpcC", u32(0x01000000), u8(profile, level, (depth << 4) | (1 << 1), 1, 1, 1, 0, 0)) : box("avcC", setup!);
  const code = (map: Record<string, number>, v?: string | null) => map[v ?? ""] ?? 2;
  const colr = colour?.matrix
    ? box("colr", text("nclx"), u16(code({ bt709: 1, bt470bg: 5, smpte170m: 6 }, colour.primaries), code({ bt709: 1, smpte170m: 6, "iec61966-2-1": 13 }, colour.transfer), code({ rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 }, colour.matrix)), u8(colour.fullRange ? 128 : 0))
    : u8();
  const entry = box(vp9 ? "vp09" : "avc1", u32(0), u16(0, 1), u32(0, 0, 0, 0), u16(w, h), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 0xffff), config, colr);
  const keys = frames.flatMap((f, i) => (f.key ? [i + 1] : []));
  const late = frames.map((f, i) => (f.at - i) * TICK);
  const table = (offset: number) =>
    box("stbl",
      box("stsd", u32(0, 1), entry),
      box("stts", u32(0, 1, frames.length, TICK)),
      // Only encoders that send frames out of order need this one.
      ...(late.some(Boolean) ? [box("ctts", u32(0x01000000, packed(late).length, ...packed(late).flat().map((x) => x >>> 0)))] : []),
      box("stss", u32(0, keys.length, ...keys)),
      box("stsc", u32(0, 1, 1, frames.length, 1)),
      box("stsz", u32(0, 0, frames.length, ...frames.map((f) => f.data.length))),
      box("stco", u32(0, 1, offset)));
  const moov = (offset: number) =>
    box("moov",
      box("mvhd", u32(0, 0, 0, 1000, ms, 0x10000), u16(0x100, 0), u32(0, 0), MATRIX, new Uint8Array(24), u32(2)),
      box("trak",
        box("tkhd", u32(3, 0, 0, 1, 0, ms, 0, 0), u16(0, 0, 0, 0), MATRIX, u32(w * 65536, h * 65536)),
        box("mdia",
          box("mdhd", u32(0, 0, 0, scale, length), u16(0x55c4, 0)),
          box("hdlr", u32(0, 0), text("vide"), new Uint8Array(12), text("Trailbook\0")),
          box("minf", box("vmhd", u32(1, 0, 0)), box("dinf", box("dref", u32(0, 1), box("url ", u32(1)))), table(offset)))));
  const ftyp = box("ftyp", text("isom"), u32(512), text(vp9 ? "isomiso2mp41" : "isomiso2avc1mp41"));
  const offset = ftyp.length + moov(0).length + 8;
  const size = frames.reduce((a, f) => a + f.data.length, 0);
  return new Blob([ftyp, moov(offset), u32(size + 8), text("mdat"), ...frames.map((f) => f.data)], { type: "video/mp4" });
}
