import { imageMeta, isHeif } from "./meta";
import type { Meta } from "./types";

export type Job = { id: number; file: Blob } | { id: number; file: Blob; edge: number; quality: number };
export type Done = { id: number; error: string } | { id: number; small: Blob; large: Blob; w: number; h: number; meta: Meta } | { id: number; blob: Blob };

type Source = ImageBitmap | OffscreenCanvas;
const LARGE = 2000;
const SMALL = 560;

async function jpeg(src: Source, edge: number, quality: number) {
  const k = Math.min(1, edge / Math.max(src.width, src.height));
  const c = new OffscreenCanvas(Math.max(1, Math.round(src.width * k)), Math.max(1, Math.round(src.height * k)));
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = "high";
  g.drawImage(src, 0, 0, c.width, c.height);
  return { blob: await c.convertToBlob({ type: "image/jpeg", quality }), canvas: c };
}

let decoder: Promise<any> | undefined;
/** The 2 MB decoder is only fetched when a browser without its own HEIC support meets a HEIC file. */
async function decodeHeic(bytes: Uint8Array): Promise<OffscreenCanvas> {
  const lib = await (decoder ??= import("libheif-js/libheif-wasm/libheif-bundle.mjs").then(async (m) => {
    const l = m.default();
    await l.ready;
    return l;
  }));
  const images = new lib.HeifDecoder().decode(bytes) as any[];
  try {
    // Portrait, spatial and burst files hold several pictures. The primary one is what the phone shows.
    const img = images.find((i) => i.is_primary?.()) ?? images[0];
    if (!img) throw new Error("heic");
    const w = img.get_width();
    const h = img.get_height();
    const c = new OffscreenCanvas(w, h);
    const g = c.getContext("2d")!;
    const px = g.createImageData(w, h);
    await new Promise<void>((ok, fail) => img.display(px, (r: unknown) => (r ? ok() : fail(new Error("heic")))));
    // Files without transparency leave alpha empty in some builds.
    for (let i = 3; i < px.data.length; i += 4) px.data[i] = 255;
    g.putImageData(px, 0, 0);
    return c;
  } finally {
    for (const i of images) i.free?.();
  }
}

async function read(file: Blob) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const heic = isHeif(bytes);
  const meta = await imageMeta(bytes);
  let src: Source;
  try {
    // Safari decodes HEIC itself, faster than the fallback.
    src = await createImageBitmap(heic ? new Blob([bytes], { type: "image/heic" }) : file, { imageOrientation: "from-image" });
  } catch {
    if (!heic) throw new Error("file");
    try {
      src = await decodeHeic(bytes);
    } catch {
      throw new Error("heic");
    }
  }
  const { width: w, height: h } = src;
  const large = await jpeg(src, LARGE, 0.86);
  if ("close" in src) src.close();
  const small = await jpeg(large.canvas, SMALL, 0.78);
  return { small: small.blob, large: large.blob, w, h, meta };
}

self.onmessage = async (e: MessageEvent<Job>) => {
  const job = e.data;
  try {
    if ("edge" in job) {
      const src = await createImageBitmap(job.file);
      const { blob } = await jpeg(src, job.edge, job.quality);
      src.close();
      // Never make a photo bigger by compressing it again.
      self.postMessage({ id: job.id, blob: blob.size < job.file.size ? blob : job.file } satisfies Done);
    } else self.postMessage({ id: job.id, ...(await read(job.file)) } satisfies Done);
  } catch (err) {
    self.postMessage({ id: job.id, error: err instanceof Error && /^(heic|file)$/.test(err.message) ? err.message : "file" } satisfies Done);
  }
};
