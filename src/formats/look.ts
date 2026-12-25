import { stopColour } from "../story";

// Trailbook's colours for everything that isn't drawn by the browser's own styles. The same as in story.css.
export const INK = "#2f0d36";
export const TOMATO = "#c4281c";
export const SAFFRON = "#ffb81c";
export const ROUTE = "#b3134f";
export const CREAM = "#fffaf0";
const FILL: Record<string, string> = { tomato: TOMATO, saffron: SAFFRON, jade: "#00665c", magenta: "#a8124c" };
export const fill = (i: number) => FILL[stopColour(i)];
export const textOn = (i: number) => (stopColour(i) === "saffron" ? INK : "#ffffff");

export interface Box { x: number; y: number; w: number; h: number }
/** The part of a picture that fills a box without stretching. */
export function crop(w: number, h: number, box: { w: number; h: number }): Box {
  const k = Math.min(w / box.w, h / box.h);
  return { x: (w - box.w * k) / 2, y: (h - box.h * k) / 2, w: box.w * k, h: box.h * k };
}
/** A few items spread evenly over a list. */
export function spread<A>(list: A[], n: number): A[] {
  return list.length <= n ? list : Array.from({ length: n }, (_, i) => list[Math.floor((i * list.length) / n)]);
}
