import "./story.css";
import { translator } from "./i18n";
import { type Backdrop, TripMap } from "./map";
import { StoryView, h } from "./story";
import type { Story } from "./types";

// The script inside an exported page. Pictures sit as text further down the file and
// are decoded only when they come near the screen, so large albums still open.
const { story, backdrop } = JSON.parse(document.getElementById("story")!.textContent!) as { story: Story; backdrop?: Backdrop };
const loaded = new Promise<void>((ok) => (document.readyState === "loading" ? addEventListener("DOMContentLoaded", () => ok()) : ok()));
const urls = new Map<string, Promise<string>>();

function media(id: string, size: string) {
  const key = size === "v" ? `v-${id}` : `p-${id}`;
  let url = urls.get(key);
  if (!url) {
    url = (async () => {
      if (!document.getElementById(key)) await loaded;
      const el = document.getElementById(key);
      if (!el) throw new Error("missing");
      const raw = atob(el.textContent!.trim());
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      const out = URL.createObjectURL(new Blob([bytes], { type: el.dataset.type }));
      el.remove();
      return out;
    })();
    urls.set(key, url);
  }
  return url;
}

const t = translator(story.lang);
const mapEl = h("div", { class: "map", role: "region", "aria-label": t("map") });
let map: TripMap | undefined;
const view = new StoryView(story, { media, mapSlot: h("div", { class: "map-wrap" }, mapEl), onReach: (id) => map?.follow(id) });
document.getElementById("page")!.replaceChildren(view.el, h("footer", { class: "made" }, t("made")));
map = new TripMap(mapEl, { t, lang: story.lang, backdrop, onStop: (id) => view.go(id) });
map.show(story.stops, true);
