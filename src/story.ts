import { type T, plural, translator } from "./i18n";
import type { Highlight, MediaSize, OwnQuiz, Quiz, Story, StoryPhoto, StoryStop } from "./types";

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
  quiz(id: string, v: OwnQuiz | undefined): void;
  otherQuiz(id: string): void;
}
export interface StoryOptions { media(id: string, size: MediaSize): Promise<string>; edits?: Edits; mapSlot?: HTMLElement; /** Goes under the facts on the cover. */ coverSlot?(): Child; /** Called as the reader moves from stop to stop; undefined above the first one. */ onReach?(id: string | undefined): void }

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
  private nav = h("nav", { class: "stopbar" });
  private body = h("div", { class: "body" });
  private score = h("div", { class: "score", role: "status" });
  private at?: string;
  /** Answers given on this visit, by stop, with the question they belong to. */
  private given = new Map<string, { ask: string; pick: number }>();
  private writing?: string;
  private frame = 0;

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
    addEventListener("scroll", this.track, { passive: true });
    addEventListener("resize", this.track);
  }
  destroy() {
    removeEventListener("scroll", this.track);
    removeEventListener("resize", this.track);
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
  updateStop(story: Story, id: string, force = false) {
    this.story = story;
    const i = story.stops.findIndex((s) => s.id === id);
    const old = this.sections.get(id);
    if (i < 0 || !old) return;
    if (!force && this.writing === id) return;
    if (old.contains(document.activeElement) && document.activeElement instanceof HTMLTextAreaElement) {
      old.addEventListener("focusout", () => setTimeout(() => this.updateStop(this.story, id)), { once: true });
      return;
    }
    const fresh = this.stop(story.stops[i], i);
    this.sections.set(id, fresh);
    old.replaceWith(fresh);
    this.drawNav();
    this.drawScore();
  }
  go(id: string) {
    this.scroll(this.sections.get(id));
  }
  /** Back to where the whole route is in view. */
  home() {
    this.scroll(this.body);
  }
  private scroll(el?: HTMLElement) {
    el?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }

  /** Marks the stop being read in the bar and on the map. */
  private track = () => {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      if (!this.el.isConnected) return;
      const top = this.nav.getBoundingClientRect().bottom;
      const line = top + innerHeight * 0.25;
      let now: string | undefined;
      // At the start of the story, the whole route is the subject, even with stop 1 in view beside the map.
      if (this.body.getBoundingClientRect().top < top - 8) for (const [id, el] of this.sections) if (el.getBoundingClientRect().top <= line) now = id;
      if (now === this.at) return;
      this.at = now;
      this.mark();
      this.opts.onReach?.(now);
    });
  };
  private mark() {
    const strip = this.nav.querySelector<HTMLElement>(".stopbar-strip");
    if (!strip) return;
    for (const b of strip.querySelectorAll<HTMLElement>("button")) {
      const on = b.dataset.id === this.at;
      b.toggleAttribute("aria-current", on);
      if (on) strip.scrollTo({ left: b.offsetLeft - (strip.clientWidth - b.offsetWidth) / 2 });
    }
    if (!this.at) strip.scrollTo({ left: 0 });
    this.nav.querySelector(".stopbar-map")!.toggleAttribute("aria-current", !this.at);
  }
  private drawNav() {
    const { t, story } = this;
    this.nav.hidden = !story.stops.length;
    this.nav.setAttribute("aria-label", t("stopsNav"));
    this.nav.replaceChildren(
      h("button", { type: "button", class: "stopbar-map", onclick: () => this.leave() }, t("overview")),
      h(
        "div",
        { class: "stopbar-strip" },
        ...story.stops.map((s, i) => h("button", { type: "button", class: stopColour(i), "data-id": s.id, onclick: () => this.go(s.id) }, h("b", {}, this.solved(s) ? "✓" : String(i + 1)), h("span", {}, s.name))),
      ),
    );
    this.mark();
  }
  private leave() {
    this.home();
    this.opts.onReach?.(undefined);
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
    this.body.replaceChildren(
      this.opts.mapSlot ?? "",
      h(
        "div",
        { class: "stops" },
        ...story.stops.map((s, i) => {
          const el = this.stop(s, i);
          this.sections.set(s.id, el);
          return el;
        }),
        this.score,
      ),
    );
    this.drawNav();
    this.drawScore();
    this.el.replaceChildren(
      h(
        "header",
        { class: `cover n${picks.length}` },
        h("div", { class: "cover-text" }, this.text("h1", "title", story.title, t("titleLabel"), this.opts.edits?.title), h("p", { class: "facts" }, facts.join(" · ")), this.opts.coverSlot?.()),
        h("div", { class: "cover-photos" }, ...picks.map((p) => this.picture(p, "l", ""))),
      ),
      this.nav,
      this.body,
    );
    this.track();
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
      this.quiz(s),
      this.highlights(s),
      this.foot(i),
    );
    return el;
  }

  private foot(i: number) {
    const next = this.story.stops[i + 1];
    return h(
      "p",
      { class: "stop-foot" },
      h("button", { type: "button", onclick: () => this.leave() }, this.t("backToMap")),
      next && h("button", { type: "button", onclick: () => this.go(next.id) }, this.t("nextStop", { name: next.name })),
    );
  }

  private answer(s: StoryStop) {
    const g = this.given.get(s.id);
    return g && s.quiz && g.ask === s.quiz.ask + (s.quiz.quote ?? "") ? g.pick : undefined;
  }
  private solved = (s: StoryStop) => !!s.quiz && this.answer(s) === s.quiz.answer;

  private drawScore() {
    const { t } = this;
    const all = this.story.stops.filter((s) => s.quiz);
    const done = all.filter((s) => this.answer(s) !== undefined).length;
    const vars = { n: all.filter(this.solved).length, total: all.length };
    this.score.hidden = !done;
    this.score.replaceChildren(
      h("p", {}, t(done === all.length ? "scoreDone" : "score", vars)),
      ...(done === all.length ? [h("button", { type: "button", onclick: () => (this.given.clear(), this.draw(), this.home()) }, t("again"))] : []),
    );
  }

  private quiz(s: StoryStop): HTMLElement | null {
    const { t } = this;
    const e = this.opts.edits;
    // Wrong answers come from the other stops, so wait until all of them are known.
    if (this.story.stops.some((x) => x.pending)) return null;
    const again = () => this.updateStop(this.story, s.id, true);
    const link = (key: Parameters<T>[0], run: () => void) => h("button", { type: "button", class: "link", onclick: run }, t(key));
    if (e && this.writing === s.id) return this.quizForm(s, e, again);
    const write = () => ((this.writing = s.id), again());
    const tools =
      e &&
      h(
        "p",
        { class: "quiz-tools" },
        !s.own && s.quiz && link("quizOther", () => e.otherQuiz(s.id)),
        link(s.own && s.own !== "off" ? "quizEdit" : "quizOwn", write),
        s.own ? link("quizAuto", () => e.quiz(s.id, undefined)) : s.quiz && link("quizOff", () => e.quiz(s.id, "off")),
      );
    if (!s.quiz) return e ? h("div", { class: "quiz none" }, !s.own && h("p", {}, t("quizNone")), tools) : null;
    const box = h("div", { class: "quiz" });
    const q: Quiz = s.quiz;
    const show = () => {
      const pick = this.answer(s);
      const open = pick === undefined;
      box.replaceChildren(
        h("h3", {}, t("quiz")),
        h("p", { class: "quiz-ask" }, q.ask),
        ...(q.quote ? [h("blockquote", {}, q.quote)] : []),
        h(
          "div",
          { class: "quiz-options" },
          ...q.options.map((o, k) =>
            h(
              "button",
              {
                type: "button",
                class: open ? "" : k === q.answer ? "good" : k === pick ? "bad" : "rest",
                "aria-disabled": !open && "true",
                onclick: () => {
                  if (this.answer(s) !== undefined) return;
                  this.given.set(s.id, { ask: q.ask + (q.quote ?? ""), pick: k });
                  show();
                  box.querySelector<HTMLElement>(".quiz-result")?.focus({ preventScroll: true });
                  this.drawNav();
                  this.drawScore();
                },
              },
              o,
            ),
          ),
        ),
        ...(open ? [] : [h("p", { class: "quiz-result", tabindex: "-1" }, h("strong", {}, pick === q.answer ? t("right") : t("wrong", { answer: q.options[q.answer] })), q.why ? ` ${q.why}` : "")]),
        ...(tools ? [tools] : []),
      );
    };
    show();
    return box;
  }

  private quizForm(s: StoryStop, e: Edits, again: () => void) {
    const { t } = this;
    const own = s.own && s.own !== "off" ? s.own : undefined;
    const field = (key: Parameters<T>[0], value: string) => {
      const input = h("input", { type: "text", value, maxlength: 200 });
      return { input, el: h("label", {}, t(key), input) };
    };
    const f = [field("quizAsk", own?.ask ?? ""), field("quizRight", own?.right ?? ""), field("quizWrong1", own?.wrong[0] ?? ""), field("quizWrong2", own?.wrong[1] ?? "")];
    return h(
      "form",
      {
        class: "quiz",
        onsubmit: (ev: Event) => {
          ev.preventDefault();
          this.writing = undefined;
          const [ask, right, w1, w2] = f.map((x) => x.input.value.trim());
          // An unfinished question would leave the stop without a quiz, so it falls back to the automatic one.
          if (ask && right && (w1 || w2)) e.quiz(s.id, { ask, right, wrong: [w1, w2].filter(Boolean) });
          else if (own) e.quiz(s.id, undefined);
          else again();
        },
      },
      h("h3", {}, t("quiz")),
      ...f.map((x) => x.el),
      h("p", { class: "hint" }, t("quizHint")),
      h("p", { class: "quiz-tools" }, h("button", { type: "submit", class: "quiz-done" }, t("done")), h("button", { type: "button", class: "link", onclick: () => ((this.writing = undefined), again()) }, t("cancel"))),
    );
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
