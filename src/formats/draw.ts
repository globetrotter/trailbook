import { getMedia } from "../db";
import type { StoryPhoto } from "../types";
import { type Box, CREAM, INK, ROUTE, crop, fill, textOn } from "./look";
import { CREDIT_TEXT, type Point } from "./still";
import { wrap } from "./font";

// What the share image and the video have in common.

export type Pen = CanvasRenderingContext2D;
export const TITLE = '"Yeseva One", Georgia, serif';
export const TEXT = '"Nunito Sans", system-ui, sans-serif';

/** Canvas text doesn't wait for web fonts, so fetch the ones it will need. */
export const loadFonts = (text: string) => Promise.all([`40px ${TITLE}`, `400 40px ${TEXT}`, `800 40px ${TEXT}`].map((f) => document.fonts.load(f, `${text} Őőű09`)));

export async function openPhoto(p: StoryPhoto) {
  const src = await getMedia(p.id, "l");
  if (!src) throw new Error("missing photo");
  return createImageBitmap(src);
}
export function drawPhoto(g: Pen, img: ImageBitmap, b: Box, zoom = 1) {
  const c = crop(img.width, img.height, b);
  const [w, h] = [c.w / zoom, c.h / zoom];
  g.imageSmoothingQuality = "high";
  g.drawImage(img, c.x + (c.w - w) / 2, c.y + (c.h - h) / 2, w, h, b.x, b.y, b.w, b.h);
}

/** The largest size at which text fits into so many lines. The last line is shortened if even the smallest is too big. */
export function fitText(g: Pen, text: string, font: (size: number) => string, most: number, least: number, width: number, count: number) {
  const measure = (s: string) => g.measureText(s).width;
  let size = most;
  for (; ; size -= 2) {
    g.font = font(size);
    const lines = wrap(text, width, measure);
    if (lines.length <= count && text.split(/\s+/).every((w) => measure(w) <= width)) return { size, lines };
    if (size - 2 < least) {
      const kept = lines.slice(0, count);
      if (lines.length > count) {
        let last = kept[count - 1];
        while (last && measure(`${last}…`) > width) last = [...last].slice(0, -1).join("");
        kept[count - 1] = `${last.trimEnd()}…`;
      }
      return { size, lines: kept };
    }
  }
}

export function drawRoute(g: Pen, path: Point[], k: number) {
  if (path.length < 2) return;
  g.save();
  g.lineCap = g.lineJoin = "round";
  g.beginPath();
  path.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.strokeStyle = CREAM;
  g.lineWidth = 8 * k;
  g.stroke();
  g.strokeStyle = ROUTE;
  g.lineWidth = 4 * k;
  g.setLineDash([0.01, 9 * k]);
  g.stroke();
  g.restore();
}
export function drawPin(g: Pen, p: Point, i: number, r: number) {
  g.beginPath();
  g.arc(p.x, p.y, r, 0, 7);
  g.fillStyle = fill(i);
  g.fill();
  g.strokeStyle = CREAM;
  g.lineWidth = r / 6;
  g.stroke();
  const n = String(i + 1);
  g.fillStyle = textOn(i);
  g.font = `800 ${r * (n.length > 2 ? 0.75 : 1)}px ${TEXT}`;
  g.textAlign = "center";
  g.fillText(n, p.x, p.y + r * 0.35);
  g.textAlign = "left";
}
/** Names the map's makers, as their licence asks. */
export function drawCredit(g: Pen, x: number, y: number, size: number, align: "left" | "right") {
  g.font = `400 ${size}px ${TEXT}`;
  const w = g.measureText(CREDIT_TEXT).width + size;
  const left = align === "left" ? x : x - w;
  g.fillStyle = `${CREAM}d9`;
  g.fillRect(left, y - size * 1.6, w, size * 1.6);
  g.fillStyle = INK;
  g.fillText(CREDIT_TEXT, left + size / 2, y - size * 0.5);
}
