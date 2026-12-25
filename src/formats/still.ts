import { Map as GlMap } from "maplibre-gl";
import { TILES, mapStyle } from "../mapstyle";
import type { Lang } from "../types";

// Still pictures of the map, and the sums that put the route in the right spot on them.

export interface Point { x: number; y: number }
/** A north-up piece of the map: the world is 1 wide, `scale` pixels per world. */
export interface View { x: number; y: number; scale: number; w: number; h: number }
export interface Pads { top: number; right: number; bottom: number; left: number }

export const CREDIT_TEXT = "OpenFreeMap © OpenMapTiles, data from OpenStreetMap";
export const LAND = "#ffe8bf";
const TILE = 512;

export function world(lat: number, lon: number): Point {
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return { x: lon / 360 + 0.5, y: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI) };
}
export const degrees = (p: Point) => ({ lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * p.y))) * 180) / Math.PI, lon: (p.x - 0.5) * 360 });
/** The stops in order, taking the short way across the date line. */
export function line(stops: { lat: number; lon: number }[]): Point[] {
  let shift = 0;
  return stops.map((s, i) => {
    const d = i ? s.lon - stops[i - 1].lon : 0;
    if (d > 180) shift--;
    else if (d < -180) shift++;
    const p = world(s.lat, s.lon);
    return { x: p.x + shift, y: p.y };
  });
}
/** The closest view in which all points keep clear of the edges. */
export function frame(points: Point[], w: number, h: number, pad: Pads, maxZoom: number, margin = 1): View {
  const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const fit = Math.min((w - pad.left - pad.right) / Math.max(x1 - x0, 1e-9), (h - pad.top - pad.bottom) / Math.max(y1 - y0, 1e-9), TILE * 2 ** maxZoom);
  // The map has no more to show above and below the world. A margin leaves room around the view for moving it.
  const half = (h * margin) / 2;
  const scale = Math.max(fit, 2 * half, TILE);
  const y = (y0 + y1) / 2 + (pad.bottom - pad.top) / 2 / scale;
  return { x: (x0 + x1) / 2 + (pad.right - pad.left) / 2 / scale, y: Math.max(half / scale, Math.min(1 - half / scale, y)), scale, w, h };
}
export const on = (v: View, p: Point): Point => ({ x: (p.x - v.x) * v.scale + v.w / 2, y: (p.y - v.y) * v.scale + v.h / 2 });

/** Draws map pictures one after the other. Without internet or WebGL it gives none. */
export class Painter {
  private box = document.createElement("div");
  private map?: GlMap;
  private online = fetch(TILES).then((r) => r.ok, () => false);
  constructor(private lang: Lang) {}

  async paint(v: View, ratio: number): Promise<HTMLCanvasElement | undefined> {
    if (!(await this.online)) return undefined;
    const { lat, lon } = degrees(v);
    const at = { center: [lon, lat] as [number, number], zoom: Math.log2(v.scale / TILE) };
    try {
      this.box.style.cssText = `position:fixed;left:-9999px;top:0;width:${v.w}px;height:${v.h}px`;
      if (!this.map) {
        document.body.append(this.box);
        this.map = new GlMap({
          container: this.box, style: mapStyle(this.lang), interactive: false, attributionControl: false, pixelRatio: ratio, fadeDuration: 0,
          maxCanvasSize: [8192, 8192], canvasContextAttributes: { preserveDrawingBuffer: true }, ...at,
        });
      } else {
        this.map.setPixelRatio(ratio);
        this.map.resize();
        this.map.jumpTo(at);
      }
      const m = this.map;
      // On a slow connection, a map with gaps is better than none.
      await new Promise<void>((ok) => {
        const late = setTimeout(ok, 20_000);
        m.once("idle", () => (clearTimeout(late), ok()));
        m.triggerRepaint();
      });
      const c = document.createElement("canvas");
      c.width = Math.round(v.w * ratio);
      c.height = Math.round(v.h * ratio);
      const g = c.getContext("2d")!;
      g.fillStyle = LAND;
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(m.getCanvas(), 0, 0, c.width, c.height);
      return c;
    } catch {
      this.online = Promise.resolve(false);
      return undefined;
    }
  }
  close() {
    this.map?.remove();
    this.box.remove();
  }
}
