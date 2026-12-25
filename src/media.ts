import { videoMeta } from "./meta";
import type { Done } from "./media.worker";
import type { Meta } from "./types";

interface Slot { worker: Worker; done: number }
interface Task { file: Blob; edge?: number; quality?: number; ok: (d: any) => void; fail: (e: Error) => void }

const phone = navigator.maxTouchPoints > 0;
const LIMIT = Math.max(1, Math.min(phone ? 2 : 4, (navigator.hardwareConcurrency || 2) - 1));
const TIMEOUT = 90_000;
const idle: Slot[] = [];
const queue: Task[] = [];
let busy = 0;
let nextId = 1;

function pump() {
  while (queue.length && busy < LIMIT) {
    const task = queue.shift()!;
    const slot = idle.pop() ?? { worker: new Worker(new URL("./media.worker.ts", import.meta.url), { type: "module" }), done: 0 };
    const id = nextId++;
    busy++;
    const finish = (reuse: boolean) => {
      clearTimeout(timer);
      busy--;
      // The HEIC decoder's memory only grows, so retire a worker before it gets heavy.
      if (reuse && ++slot.done < 60) idle.push(slot);
      else slot.worker.terminate();
      pump();
    };
    const timer = setTimeout(() => {
      finish(false);
      task.fail(new Error("timeout"));
    }, TIMEOUT);
    slot.worker.onmessage = (e: MessageEvent<Done>) => {
      if (e.data.id !== id) return;
      finish(true);
      if ("error" in e.data) task.fail(new Error(e.data.error));
      else task.ok(e.data);
    };
    slot.worker.onerror = () => {
      finish(false);
      task.fail(new Error("file"));
    };
    slot.worker.postMessage({ id, file: task.file, ...(task.edge ? { edge: task.edge, quality: task.quality } : {}) });
  }
}
function submit<T>(t: Omit<Task, "ok" | "fail">, first = false) {
  return new Promise<T>((ok, fail) => {
    const task = { ...t, ok, fail };
    if (first) queue.unshift(task);
    else queue.push(task);
    pump();
  });
}

export interface Read { small: Blob; large: Blob; w: number; h: number; meta: Meta; clip?: Blob }
export const readImage = (file: Blob) => submit<Read>({ file });
export const shrink = (file: Blob, edge: number, quality: number) => submit<{ blob: Blob }>({ file, edge, quality }).then((r) => r.blob);
export const PARALLEL = LIMIT;

/** Clips up to this size are kept and can travel inside the export; longer ones become a picture. */
export const MAX_CLIP = 40e6;

export async function readVideo(file: File): Promise<Read> {
  const meta = await videoMeta(file).catch(() => ({}));
  const frame = await poster(file);
  const { small, large, w, h } = await readImage(frame);
  return { small, large, w, h, meta, clip: file.size <= MAX_CLIP ? file : undefined };
}

async function poster(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  const wait = (name: string) =>
    new Promise<void>((ok, fail) => {
      const t = setTimeout(() => fail(new Error("timeout")), 12_000);
      v.addEventListener(name, () => (clearTimeout(t), ok()), { once: true });
      v.addEventListener("error", () => (clearTimeout(t), fail(new Error("file"))), { once: true });
    });
  const c = document.createElement("canvas");
  const g = c.getContext("2d")!;
  try {
    const loaded = wait("loadeddata");
    v.src = url;
    // iPhones load a clip only once it plays.
    void v.play().catch(() => {});
    await loaded;
    v.pause();
    const moved = wait("seeked");
    v.currentTime = Math.min(0.5, (v.duration || 1) / 3);
    await moved;
    if (!v.videoWidth) throw new Error("file");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    g.drawImage(v, 0, 0);
  } catch {
    // This browser lacks the codec (iPhone HEVC clips in some browsers). Keep the clip behind a plain picture.
    c.width = 1280;
    c.height = 720;
    g.fillStyle = "#3b1144";
    g.fillRect(0, 0, 1280, 720);
    g.fillStyle = "#ffb81c";
    g.beginPath();
    g.moveTo(560, 250);
    g.lineTo(760, 360);
    g.lineTo(560, 470);
    g.fill();
  } finally {
    v.removeAttribute("src");
    v.load();
    URL.revokeObjectURL(url);
  }
  return new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error("file"))), "image/jpeg", 0.92));
}
