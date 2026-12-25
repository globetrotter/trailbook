import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MaplibreGL } from "@maplibre/maplibre-gl-leaflet";
import type { T } from "./i18n";
import { CREDIT, TILES, mapStyle } from "./mapstyle";
import { stopColour } from "./story";
import type { Lang } from "./types";

export interface Pin { id: string; lat: number; lon: number; name: string }
export interface Backdrop { src: string; bounds: [[number, number], [number, number]] }

export class TripMap {
  readonly map: L.Map;
  private route = L.layerGroup();
  private base?: L.Layer;
  private still?: L.ImageOverlay;
  private pins: Pin[] = [];
  private picking = false;
  private marks = new Map<string, { at: L.LatLng; marker: L.Marker; pin: HTMLElement }>();
  private current?: string;
  private online?: Promise<boolean>;
  private hint = document.createElement("p");
  private hiding?: ReturnType<typeof setTimeout>;

  constructor(
    private box: HTMLElement,
    private opts: { t: T; lang: Lang; onStop: (id: string) => void; onPick?: (p: { lat: number; lon: number }) => void; backdrop?: Backdrop },
  ) {
    this.map = L.map(box, { zoomControl: false, scrollWheelZoom: false, maxZoom: 18, minZoom: 2, zoomSnap: 0.5, worldCopyJump: true }).setView([30, 15], 2);
    this.map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    this.map.attributionControl.addAttribution(CREDIT);
    L.control.zoom({ position: "topright" }).addTo(this.map);
    this.route.addTo(this.map);
    // The wheel scrolls the story until the map has been clicked.
    this.map.on("focus", () => this.map.scrollWheelZoom.enable());
    this.map.on("blur", () => this.map.scrollWheelZoom.disable());
    this.map.on("click", (e: L.LeafletMouseEvent) => {
      const p = e.latlng.wrap();
      if (this.picking) this.opts.onPick?.({ lat: p.lat, lon: p.lng });
    });
    if (opts.backdrop) this.still = L.imageOverlay(opts.backdrop.src, opts.backdrop.bounds, { pane: "tilePane" }).addTo(this.map);
    new ResizeObserver(() => {
      if (!box.isConnected) return;
      this.map.invalidateSize();
      this.fingers();
    }).observe(box);
    this.hint.className = "map-hint";
    this.hint.setAttribute("aria-hidden", "true");
    box.append(this.hint);
    box.addEventListener("touchmove", (e) => {
      if (this.map.dragging.enabled()) return;
      clearTimeout(this.hiding);
      this.hint.textContent = this.opts.t("twoFingers");
      this.hint.classList.toggle("on", e.touches.length === 1);
      this.hiding = setTimeout(() => this.hint.classList.remove("on"), 900);
    }, { passive: true });
    void this.drawBase();
  }

  /** Where the map fills the width of a phone, one finger scrolls the story instead of getting stuck on the map. */
  private fingers() {
    const narrow = matchMedia("(hover: none) and (pointer: coarse)").matches && this.box.clientWidth > innerWidth * 0.8;
    if (narrow) this.map.dragging.disable();
    else this.map.dragging.enable();
  }

  private async drawBase() {
    this.online ??= fetch(TILES).then((r) => r.ok, () => false);
    const lang = this.opts.lang;
    const ok = await this.online;
    if (lang !== this.opts.lang) return;
    if (ok) {
      try {
        const layer = new MaplibreGL({ style: mapStyle(lang) } as any);
        layer.addTo(this.map);
        this.base?.remove();
        this.base = layer;
        // The stored picture only bridges the time until the live map has drawn itself.
        layer.getMaplibreMap().once("idle", () => this.still?.remove());
        return;
      } catch {
        // No WebGL: the route still draws on the plain ground.
      }
    }
    if (!this.opts.backdrop && !this.box.querySelector(".map-note")) {
      const p = document.createElement("p");
      p.className = "map-note";
      p.textContent = this.opts.t("mapOffline");
      this.box.append(p);
    }
  }

  setLang(lang: Lang, t: T) {
    this.opts.lang = lang;
    this.opts.t = t;
    void this.drawBase();
  }

  setPicking(on: boolean) {
    this.picking = on;
    this.box.classList.toggle("picking", on);
  }

  show(pins: Pin[], refit: boolean) {
    this.pins = pins;
    this.route.clearLayers();
    this.marks.clear();
    // Take the short way across the date line instead of crossing the whole map.
    let shift = 0;
    const line = pins.map((p, i) => {
      if (i) {
        const d = p.lon - pins[i - 1].lon;
        if (d > 180) shift -= 360;
        else if (d < -180) shift += 360;
      }
      return L.latLng(p.lat, p.lon + shift);
    });
    L.polyline(line, { color: "#fffaf0", weight: 8, opacity: 0.95, interactive: false }).addTo(this.route);
    L.polyline(line, { color: "#b3134f", weight: 4, dashArray: "1 9", lineCap: "round", interactive: false }).addTo(this.route);
    pins.forEach((p, i) => {
      const c = stopColour(i);
      const pin = document.createElement("span");
      pin.className = `pin ${c}`;
      pin.textContent = String(i + 1);
      const marker = L.marker(line[i], {
        icon: L.divIcon({ html: pin, className: "", iconSize: [36, 36], iconAnchor: [18, 18] }),
        title: p.name,
        alt: `${this.opts.t("stop", { n: i + 1 })} ${p.name}`,
        riseOnHover: true,
      })
        // While placing photos, tapping a stop puts them there.
        .on("click", () => (this.picking ? this.opts.onPick?.({ lat: p.lat, lon: p.lon }) : this.opts.onStop(p.id)))
        .addTo(this.route);
      this.marks.set(p.id, { at: line[i], marker, pin });
    });
    this.paint();
    if (refit) this.fit(line);
  }

  fit(line?: L.LatLng[]) {
    const all = line ?? this.pins.map((p) => L.latLng(p.lat, p.lon));
    if (!all.length) return;
    this.map.fitBounds(L.latLngBounds(all), { padding: [44, 44], maxZoom: 14, animate: false });
  }
  /** Shows which stop is being read; without one, the whole route. */
  follow(id?: string) {
    this.current = id;
    this.paint();
    if (this.picking) return;
    const m = id && this.marks.get(id);
    if (!m) this.fit();
    else if (!this.map.getBounds().pad(-0.12).contains(m.at)) this.map.panTo(m.at, { animate: !matchMedia("(prefers-reduced-motion: reduce)").matches });
  }
  private paint() {
    for (const [id, m] of this.marks) {
      m.pin.classList.toggle("now", id === this.current);
      m.marker.setZIndexOffset(id === this.current ? 1000 : 0);
    }
  }
}
