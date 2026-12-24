import { type T, plural, translator } from "./i18n";
import type { Highlight, MediaSize, Story, StoryPhoto, StoryStop } from "./types";

const COLOURS = ["tomato", "saffron", "jade", "magenta"];
export const stopColour = (i: number) => COLOURS[i % COLOURS.length];
const FIRST = 9;

export interface Edits {
  title(v: string): void;
  name(id: string, v: string): void;
  note(id: string, v: string): void;
  highlights(id: string, v: Highlight[]): void;
  retry(id: string): void;
  removePhoto(id: string): void;
  movePhoto(id: string): void;
}
export interface StoryOptions { media(id: string, size: MediaSize): Promise<string>; edits?: Edits; mapSlot?: HTMLElement }

type Child = Node | string | false | undefined | null;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, any> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  el.append(...kids.filter((k): k is Node | string => !!k));
  return el;
}

/** Draws the travel story. The app passes `edits` to make it editable; the exported page leaves them out. */
export class StoryView {
  readonly el = h("article", { class: "story" });
  private t: T;
  private open = new Set<string>();
  private sections = new Map<string, HTMLElement>();
  private seen: IntersectionObserver;

  constructor(private story: Story, private opts: StoryOptions) {
    this.t = translator(story.lang);
    this.seen = new IntersectionObserver(
      (list) => {
        for (const e of list)
          if (e.isIntersecting) {
            this.seen.unobserve(e.target);
            const img = e.target as HTMLImageElement;
            opts.media(img.dataset.id!, img.dataset.size as MediaSize).then((u) => (img.src = u), () => img.classList.add("lost"));
          }
      },
      { rootMargin: "900px" },
    );
    this.draw();
  }

  private picture(p: StoryPhoto, size: MediaSize, alt: string) {
    const img = h("img", { alt, width: p.w, height: p.h, "data-id": p.id, "data-size": size, decoding: "async" });
    this.seen.observe(img);
    return img;
  }

  /** Text that looks the same whether or not it can be edited. */
  private text(tag: "h1" | "h2" | "h3" | "p", cls: string, value: string, label: string, save?: (v: string) => void, hint = "") {
    if (!save) return value.trim() ? h(tag, { class: cls }, value) : null;
    const box = h("textarea", { class: cls, rows: 1, "aria-label": label, placeholder: hint, spellcheck: "true" });
    box.value = value;
    const fit = () => {
      box.style.height = "0";
      box.style.height = `${box.scrollHeight}px`;
    };
    box.addEventListener("input", () => (fit(), save(box.value)));
    if (tag !== "p") box.addEventListener("keydown", (e) => e.key === "Enter" && (e.preventDefault(), box.blur()));
    new ResizeObserver((_, o) => (box.isConnected ? fit() : o.disconnect())).observe(box);
    requestAnimationFrame(fit);
    return tag === "p" ? box : h(tag, { class: "field" }, box);
  }

  update(story: Story) {
    this.story = story;
    this.t = translator(story.lang);
    this.draw();
  }
  /** Redraws one stop, unless the person is typing in it. */
  updateStop(story: Story, id: string) {
    this.story = story;
    const i = story.stops.findIndex((s) => s.id === id);
    const old = this.sections.get(id);
    if (i < 0 || !old) return;
    if (old.contains(document.activeElement) && document.activeElement instanceof HTMLTextAreaElement) {
      old.addEventListener("focusout", () => setTimeout(() => this.updateStop(this.story, id)), { once: true });
      return;
    }
    const fresh = this.stop(story.stops[i], i);
    this.sections.set(id, fresh);
    old.replaceWith(fresh);
  }
  go(id: string) {
    this.sections.get(id)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }

  private draw() {
    this.sections.clear();
    this.seen.disconnect();
    const { story, t } = this;
    const all = story.stops.flatMap((s) => s.photos);
    const cover = all.filter((p) => p.kind === "image");
    const picks = [0, 0.4, 0.8].map((k) => cover[Math.floor(k * cover.length)]).filter((p, i, a) => p && a.indexOf(p) === i);
    const facts = [story.dates, plural(t, "stops1", "stopsN", story.stops.length), plural(t, "photos1", "photosN", all.length)].filter(Boolean);
    this.el.lang = story.lang;
    this.el.replaceChildren(
      h(
        "header",
        { class: `cover n${picks.length}` },
        h("div", { class: "cover-text" }, this.text("h1", "title", story.title, t("titleLabel"), this.opts.edits?.title), h("p", { class: "facts" }, facts.join(" · "))),
        h("div", { class: "cover-photos" }, ...picks.map((p) => this.picture(p, "l", ""))),
      ),
      h(
        "div",
        { class: "body" },
        this.opts.mapSlot ?? "",
        h(
          "div",
          { class: "stops" },
          ...story.stops.map((s, i) => {
            const el = this.stop(s, i);
            this.sections.set(s.id, el);
            return el;
          }),
        ),
      ),
    );
  }

  private stop(s: StoryStop, i: number) {
    const { t } = this;
    const e = this.opts.edits;
    const n = String(i + 1);
    const shown = this.open.has(s.id) || s.photos.length <= FIRST + 1 ? s.photos : s.photos.slice(0, FIRST);
    const el = h(
      "section",
      { class: `stop ${stopColour(i)}`, id: `stop-${n}` },
      h(
        "div",
        { class: "stop-head" },
        h("span", { class: "num", "aria-hidden": "true" }, n),
        h("div", {}, this.text("h2", "name", s.name, t("nameLabel"), e && ((v) => e.name(s.id, v)), t("stop", { n })), h("p", { class: "when" }, [s.country, s.dates].filter(Boolean).join(" · "))),
      ),
      this.text("p", "note", s.note, t("noteLabel"), e && ((v) => e.note(s.id, v)), t("noteHint")),
      h(
        "div",
        { class: `grid c${Math.min(shown.length, 4)}` },
        ...shown.map((p, k) => {
          const clip = p.kind === "video";
          return h("button", { type: "button", class: clip ? "shot clip" : "shot", onclick: () => this.lightbox(s, k) }, this.picture(p, k === 0 && s.photos.length !== 2 ? "l" : "s", t(clip ? "openClip" : "open", { n: k + 1 })));
        }),
      ),
      shown.length < s.photos.length &&
        h("button", { type: "button", class: "more", onclick: () => (this.open.add(s.id), this.updateStop(this.story, s.id)) }, t("more", { n: s.photos.length })),
      this.highlights(s),
    );
    return el;
  }

  private highlights(s: StoryStop) {
    const { t } = this;
    const e = this.opts.edits;
    if (s.pending) return h("p", { class: "status", role: "status" }, t("looking"));
    const list = s.highlights;
    if (!e && !list.length) return null;
    const save = (k: number, part: Partial<Highlight>) => {
      list[k] = { ...list[k], ...part };
      e!.highlights(s.id, list);
    };
    const redraw = () => (e!.highlights(s.id, list), this.updateStop(this.story, s.id));
    return h(
      "div",
      { class: "nearby" },
      s.failed && h("p", { class: "status" }, t("lookFailed"), " ", h("button", { type: "button", class: "link", onclick: () => e?.retry(s.id) }, t("retry"))),
      list.length > 0 && h("h3", { class: "nearby-title" }, t("nearby")),
      ...list.map((x, k) =>
        h(
          "div",
          { class: "highlight" },
          this.text("h3", "hl-title", x.title, t("hlTitle"), e && ((v) => save(k, { title: v })), t("hlTitle")),
          this.text("p", "hl-text", x.text, t("hlText"), e && ((v) => save(k, { text: v })), t("hlText")),
          h(
            "p",
            { class: "hl-foot" },
            /^https:\/\//.test(x.url) && h("a", { href: x.url, target: "_blank", rel: "noopener" }, t("readMore")),
            e && h("button", { type: "button", class: "link", onclick: () => (list.splice(k, 1), redraw()) }, t("removeHighlight")),
          ),
        ),
      ),
      e && list.length < 6 && h("button", { type: "button", class: "link add", onclick: () => (list.push({ title: "", text: "", url: "" }), redraw()) }, t("addHighlight")),
    );
  }

  private lightbox(s: StoryStop, at: number) {
    const { t } = this;
    const e = this.opts.edits;
    const stage = h("div", { class: "stage" });
    const info = h("p", { class: "lb-info" });
    const box = h("dialog", { class: "lightbox", "aria-label": s.name || t("map") });
    const close = () => box.close();
    const act = (run: (id: string) => void) => () => {
      const id = s.photos[at].id;
      close();
      run(id);
    };
    const show = async (i: number) => {
      at = (i + s.photos.length) % s.photos.length;
      const p = s.photos[at];
      const here = at;
      info.textContent = `${at + 1} / ${s.photos.length} · ${p.when}`;
      const src = await this.opts.media(p.id, "l").catch(() => "");
      if (here !== at) return;
      const img = h("img", { src, alt: `${s.name} ${p.when}` });
      if (p.kind === "video" && p.clip) {
        const clip = await this.opts.media(p.id, "v").catch(() => "");
        if (here !== at) return;
        const v = h("video", { controls: true, playsinline: true, poster: src, src: clip });
        v.addEventListener("error", () => here === at && stage.replaceChildren(img, h("p", { class: "clip-note" }, t("clipFailed"))));
        stage.replaceChildren(v);
      } else stage.replaceChildren(img, ...(p.kind === "video" ? [h("p", { class: "clip-note" }, t("noClip"))] : []));
    };
    const step = (d: number) => () => void show(at + d);
    box.append(
      h("div", { class: "lb-bar" }, info, h("button", { type: "button", onclick: close }, t("close"))),
      stage,
      h(
        "div",
        { class: "lb-bar" },
        s.photos.length > 1 && h("button", { type: "button", onclick: step(-1) }, t("prev")),
        s.photos.length > 1 && h("button", { type: "button", onclick: step(1) }, t("next")),
        h("span", { class: "gap" }),
        e && h("button", { type: "button", onclick: act(e.movePhoto) }, t("movePhoto")),
        e && h("button", { type: "button", onclick: act(e.removePhoto) }, t("removePhoto")),
      ),
    );
    box.addEventListener("keydown", (k) => {
      if (k.target instanceof HTMLVideoElement) return;
      if (k.key === "ArrowLeft") void show(at - 1);
      if (k.key === "ArrowRight") void show(at + 1);
    });
    let x0: number | undefined;
    stage.addEventListener("touchstart", (k) => (x0 = k.touches.length === 1 ? k.touches[0].clientX : undefined), { passive: true });
    stage.addEventListener("touchend", (k) => {
      const d = x0 === undefined ? 0 : k.changedTouches[0].clientX - x0;
      if (Math.abs(d) > 60) void show(at + (d < 0 ? 1 : -1));
    });
    box.addEventListener("close", () => box.remove());
    document.body.append(box);
    box.showModal();
    void show(at);
  }
}
