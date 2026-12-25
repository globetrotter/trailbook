// A ZIP file without compression: photos are already compressed, and anyone can unpack it without Trailbook.

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
export function crc32(bytes: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Plain ZIP files end at 4 GB. */
export const LIMIT = 4e9;

function record(size: number, fields: [at: number, bytes: 2 | 4, value: number][]) {
  const v = new DataView(new ArrayBuffer(size));
  for (const [at, n, value] of fields) n === 2 ? v.setUint16(at, value, true) : v.setUint32(at, value, true);
  return new Uint8Array(v.buffer);
}

export class ZipWriter {
  private parts: BlobPart[] = [];
  private index: Uint8Array<ArrayBuffer>[] = [];
  private at = 0;

  async add(name: string, data: Blob) {
    const path = new TextEncoder().encode(name);
    if (this.at + data.size > LIMIT) throw new Error("tooBig");
    const sum = crc32(new Uint8Array(await data.arrayBuffer()));
    // Version 2.0, names in UTF-8, stored as they are, dated 1 January 1980.
    const same: [number, 2 | 4, number][] = [[0, 2, 20], [2, 2, 0x800], [8, 2, 0x21], [10, 4, sum], [14, 4, data.size], [18, 4, data.size], [22, 2, path.length]];
    const shift = (by: number) => same.map(([at, n, v]): [number, 2 | 4, number] => [at + by, n, v]);
    this.index.push(record(46, [[0, 4, 0x02014b50], [4, 2, 20], ...shift(6), [42, 4, this.at]]), path);
    this.parts.push(record(30, [[0, 4, 0x04034b50], ...shift(4)]), path, data);
    this.at += 30 + path.length + data.size;
  }
  finish(type: string) {
    const size = this.index.reduce((a, b) => a + b.length, 0);
    const n = this.index.length / 2;
    return new Blob([...this.parts, ...this.index, record(22, [[0, 4, 0x06054b50], [8, 2, n], [10, 2, n], [12, 4, size], [16, 4, this.at]])], { type });
  }
}

/** Finds the files inside without reading them. */
export async function readZip(file: Blob): Promise<Map<string, Blob>> {
  const view = async (from: number, to: number) => new DataView(await file.slice(from, to).arrayBuffer());
  const bad = () => new Error("badAlbum");
  const start = Math.max(0, file.size - 65557);
  const tail = await view(start, file.size);
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw bad();
  const count = tail.getUint16(end + 10, true);
  const from = tail.getUint32(end + 16, true);
  const size = tail.getUint32(end + 12, true);
  if (from + size > file.size) throw bad();
  const list = await view(from, from + size);
  const out = new Map<string, Blob>();
  let at = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > list.byteLength || list.getUint32(at, true) !== 0x02014b50) throw bad();
    const [n, extra, note] = [28, 30, 32].map((o) => list.getUint16(at + o, true));
    if (at + 46 + n > list.byteLength) throw bad();
    const name = new TextDecoder().decode(new Uint8Array(list.buffer, at + 46, n));
    const bytes = list.getUint32(at + 20, true);
    const head = list.getUint32(at + 42, true);
    if (list.getUint16(at + 10, true) !== 0) throw bad();
    const local = await view(head, head + 30);
    if (local.byteLength < 30 || local.getUint32(0, true) !== 0x04034b50) throw bad();
    const data = head + 30 + local.getUint16(26, true) + local.getUint16(28, true);
    if (data + bytes > file.size) throw bad();
    out.set(name, file.slice(data, data + bytes));
    at += 46 + n + extra + note;
  }
  return out;
}
