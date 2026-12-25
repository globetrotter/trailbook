import "./story.css";
import { translator } from "./i18n";
import { type Backdrop, TripMap } from "./map";
import { shareLink } from "./share";
import { StoryView, h } from "./story";
import type { Story } from "./types";

// The script inside an exported page. Pictures sit as text further down the file and
// are decoded only when they come near the screen, so large albums still open.
const { story, bounds, home } = JSON.parse(document.getElementById("story")!.textContent!) as { story: Story; bounds?: Backdrop["bounds"]; home: string };
/** Pictures are written as the image tag that a browser without scripts would show. */
const source = (el: HTMLElement) => /src="([^"]*)"/.exec(el.textContent!)![1];
const mapPicture = document.getElementById("backdrop");
const backdrop = mapPicture && bounds ? { src: source(mapPicture), bounds } : undefined;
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
      const raw = atob(size === "v" ? el.textContent!.trim() : source(el).split(",")[1]);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      const out = URL.createObjectURL(new Blob([bytes], { type: size === "v" ? el.dataset.type : "image/jpeg" }));
      el.remove();
      return out;
    })();
    urls.set(key, url);
  }
  return url;
}

const t = translator(story.lang);
const mapEl = h("div", { class: "map", role: "region", "aria-label": t("map") });
// Only an album on a website has an address to share. A file on the device is shared as a file.
const online = /^https?:$/.test(location.protocol);
const share = () => online && shareLink(t, t("shareAlbum"), { title: story.title, url: location.href.split("#")[0] });
const made = h("footer", { class: "made" }, h("p", {}, t("made")), h("a", { href: home, target: "_blank", rel: "noopener noreferrer" }, t("makeOwn")), share());
let map: TripMap | undefined;
const view = new StoryView(story, { media, mapSlot: h("div", { class: "map-wrap" }, mapEl), coverSlot: share, onReach: (id) => map?.follow(id) });
document.getElementById("page")!.replaceChildren(view.el, made);
map = new TripMap(mapEl, { t, lang: story.lang, backdrop, onStop: (id) => view.go(id) });
map.show(story.stops, true);
