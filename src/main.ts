import "./story.css";
import "./app.css";
import { offerToAgents, setOpenAlbum } from "./agent";
import { countCreated, countExport, counting } from "./count";
import { deleteAlbum, dropMedia, getMedia, listAlbums, putMedia, saveAlbum } from "./db";
import { FORMATS, type Format, makeFormat } from "./formats";
import { type ExportOptions, type Quality, PRESETS, estimate, exportPage, fileName } from "./exporter";
import { HELP, type Key, LANG_NAMES, dayRange, fileSize, moment, plural, translator } from "./i18n";
import { highlightsAt, placeAt, searchPlaces } from "./lookup";
import { TripMap } from "./map";
import { PARALLEL, type Read, readImage, readVideo } from "./media";
import { type QuizSource, makeQuiz } from "./quiz";
import { shareLink, siteAddress } from "./share";
import { buildStops, clock, distance, usualOffset } from "./stops";
import { StoryView, h } from "./story";
import { uid } from "./uid";
import { type Album, LANGS, type Lang, type MediaSize, type Photo, type Story } from "./types";

const app = document.getElementById("app")!;
const firstLang = (): Lang => {
  const saved = localStorage.getItem("lang") as Lang | null;
  if (saved && LANGS.includes(saved)) return saved;
  return navigator.languages.map((l) => l.slice(0, 2) as Lang).find((l) => LANGS.includes(l)) ?? "en";
};
let lang = firstLang();
let t = translator(lang);
let leave: (() => void) | undefined;
const touch = matchMedia("(hover: none) and (pointer: coarse)").matches;

/** Keeps a phone from locking its screen, which would stop the work half way. */
async function awake<R>(work: () => Promise<R>): Promise<R> {
  const lock = navigator.wakeLock?.request("screen").catch(() => undefined);
  try {
    return await work();
  } finally {
    void lock?.then((l) => l?.release());
  }
}

function langPicker(change: (l: Lang) => void) {
  const s = h("select", { id: "lang", "aria-label": t("language"), onchange: () => change(s.value as Lang) }, ...LANGS.map((l) => h("option", { value: l, selected: l === lang }, LANG_NAMES[l])));
  return s;
}
function setLang(l: Lang) {
  lang = l;
  t = translator(l);
  localStorage.setItem("lang", l);
  document.documentElement.lang = l;
}

const urls = new Map<string, Promise<string>>();
function media(id: string, size: MediaSize) {
  const key = `${id}/${size}`;
  let u = urls.get(key);
  if (!u) {
    u = getMedia(id, size).then((b) => {
      if (!b) throw new Error("missing");
      return URL.createObjectURL(b);
    });
    u.catch(() => urls.delete(key));
    urls.set(key, u);
  }
  return u;
}
function forget() {
  for (const u of urls.values()) void u.then((x) => URL.revokeObjectURL(x), () => {});
  urls.clear();
}

const ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,video/mp4,video/webm,video/quicktime,.heic,.heif,.jpg,.jpeg,.png,.webp,.mp4,.m4v,.webm,.mov";
function filePicker(id: string, label: string, cls: string, pick: (f: File[]) => void) {
  const input = h("input", { type: "file", id, multiple: true, accept: ACCEPT, class: "sr", onchange: () => {
    const files = [...(input.files ?? [])];
    input.value = "";
    if (files.length) pick(files);
  } });
  return h("label", { class: `button ${cls}` }, input, label);
}

/** No file types here: iPhones grey out files with an ending they don't know. */
function albumPicker(pick: (f: File) => void) {
  const input = h("input", { type: "file", id: "album-file", class: "sr", onchange: () => {
    const f = input.files?.[0];
    input.value = "";
    if (f) pick(f);
  } });
  return input;
}
const isAlbumFile = (f: File) => /\.trailbook$/i.test(f.name);
let openFile: (f: File) => Promise<void> = async () => {};

const newAlbum = (demo = false): Album => ({ id: uid(), title: "", lang, radius: 0, photos: [], stops: [], updated: Date.now(), demo });

// ---------- Start page ----------

async function home() {
  leave?.();
  leave = undefined;
  setOpenAlbum();
  forget();
  document.title = "Trailbook";
  onFiles = (files) => openAlbum(newAlbum(), files);
  const albums = await listAlbums().catch(() => [] as Album[]);
  const demo = h("button", { type: "button", class: "reopen demo", onclick: async () => {
    demo.disabled = true;
    try {
      const files = await demoFiles();
      openAlbum(newAlbum(true), files);
    } catch {
      demo.disabled = false;
    }
  } }, t("demo"));
  const opened = h("p", { class: "opened", role: "status", hidden: true });
  const reopen = h("label", { class: "reopen" }, albumPicker((f) => void openFile(f)), t("openFile"));
  openFile = async (f) => {
    opened.hidden = false;
    opened.textContent = t("opening", { n: 0, total: "…" });
    try {
      const { unpackAlbum } = await import("./formats/keep");
      const album = await unpackAlbum(f, (n, total) => (opened.textContent = t("opening", { n, total })));
      openAlbum(album);
    } catch (e) {
      const why = (e as Error)?.message;
      opened.textContent = t(why === "full" || why === "newAlbum" ? why : "badAlbum");
    }
  };
  app.replaceChildren(
    h("main", { class: "home" },
      h("div", { class: "home-top" }, h("p", { class: "wordmark" }, "Trailbook"), h("a", { href: HELP[lang] }, t("howTo")), shareLink(t, t("shareSite"), { title: "Trailbook", text: t("tagline"), url: siteAddress() }), langPicker((l) => (setLang(l), void home()))),
      h("div", { class: "hero" },
        h("div", { class: "hero-text" },
          h("h1", {}, t("tagline")),
          h("p", {}, t("intro")),
          h("div", { class: "actions" }, filePicker("photos", t("choose"), "main", (f) => onFiles(f)), h("a", { class: "button second", href: `/example/${lang}.html` }, t("example"))),
          h("p", { class: "hint" }, t(touch ? "strip" : "drop")),
          h("div", { class: "start-links" }, demo, reopen),
          opened,
        ),
        h("div", { class: "hero-art", "aria-hidden": "true" }, ...["positano.jpg", "colosseum.jpg", "trastevere.jpg"].map((f) => h("img", { src: `/demo/${f}`, alt: "" }))),
      ),
      albums.length > 0 && h("section", { class: "shelf" }, h("h2", {}, t("yourAlbums")), h("div", { class: "books" }, ...albums.map(book))),
      h("section", { class: "uses" }, h("h2", {}, t("usesTitle")), h("ul", {}, ...USES.map(([title, text, f]) => h("li", {}, h("img", { src: `/demo/${f}`, alt: "", loading: "lazy" }), h("h3", {}, t(title)), h("p", {}, t(text)))))),
      h("p", { class: "privacy" }, t("privacy"), counting && ` ${t("counted")}`),
    ),
  );
}
// The same uses as on the how-to page, with pictures from the demo trip.
const USES = [["use1", "use1Text", "gelato.png"], ["use2", "use2Text", "pompeii.jpg"], ["use3", "use3Text", "fresco.webp"], ["use4", "use4Text", "fountain.jpg"]] as const;
function book(a: Album) {
  const cover = a.stops.flatMap((s) => s.photoIds)[0] ?? a.photos[0]?.id;
  const img = h("img", { alt: "" });
  if (cover) void media(cover, "s").then((u) => (img.src = u), () => {});
  return h("button", { type: "button", class: "book", onclick: () => openAlbum(a) }, img, h("strong", {}, a.title || translator(a.lang)("untitled")), h("span", {}, plural(t, "photos1", "photosN", a.photos.length)));
}
async function demoFiles() {
  const names: string[] = await (await fetch("/demo/files.json")).json();
  return Promise.all(names.map(async (n) => {
    const r = await fetch(`/demo/${n}`);
    if (!r.ok) throw new Error(n);
    return new File([await r.blob()], n, { lastModified: Date.UTC(2026, 4, 9, 18) });
  }));
}

// ---------- Album ----------

function toStory(a: Album, pending: Set<string>, failed: Set<string>): Story {
  const off = usualOffset(a.photos);
  const byId = new Map(a.photos.map((p) => [p.id, p]));
  const tt = translator(a.lang);
  const facts: QuizSource[] = a.stops.map((s, i) => ({
    id: s.id,
    name: s.name ?? (s.look[a.lang]?.name || tt("stop", { n: i + 1 })),
    lat: s.lat,
    lon: s.lon,
    highlights: s.edited[a.lang] ?? s.look[a.lang]?.highlights ?? [],
    own: s.quiz,
    turn: s.quizTurn,
  }));
  return {
    title: a.title || tt("untitled"),
    lang: a.lang,
    dates: a.stops.length ? dayRange(Math.min(...a.stops.map((s) => s.from)), Math.max(...a.stops.map((s) => s.to)), a.lang, true) : "",
    stops: a.stops.map((s, i) => {
      const look = s.look[a.lang];
      return {
        id: s.id,
        name: facts[i].name,
        country: look?.country ?? "",
        dates: dayRange(s.from, s.to, a.lang),
        note: s.note,
        lat: s.lat,
        lon: s.lon,
        highlights: structuredClone(s.edited[a.lang] ?? look?.highlights ?? []),
        pending: pending.has(s.id),
        failed: failed.has(s.id),
        quiz: makeQuiz(facts, i, a.lang),
        own: s.quiz,
        photos: s.photoIds.map((id) => {
          const p = byId.get(id)!;
          return { id, kind: p.kind, w: p.w, h: p.h, when: moment(clock(p, off), a.lang), clip: !!p.clip };
        }),
      };
    }),
  };
}

function openAlbum(album: Album, files: File[] = []) {
  leave?.();
  setLang(album.lang);
  const pending = new Set<string>();
  const failed = new Set<string>();
  const chosen = new Set<string>();
  let looking: AbortController | undefined;
  let importing: { stop: boolean } | undefined;
  let gone = false;
  const out: ExportOptions = { quality: "medium", clips: true };

  const story = () => toStory(album, pending, failed);
  const mapEl = h("div", { class: "map", role: "region" });
  const mapWrap = h("div", { class: "map-wrap" }, mapEl);
  const map = new TripMap(mapEl, { t, lang, onStop: (id) => view.go(id), onPick: (p) => placeChosen(p) });
  const view: StoryView = new StoryView(story(), {
    media,
    mapSlot: mapWrap,
    onReach: (id) => map.follow(id),
    edits: {
      title: (v) => ((album.title = v), save()),
      name: (id, v) => {
        // Clearing the name goes back to the looked-up one.
        stopOf(id).name = v.trim() ? v : undefined;
        map.show(pins(), false);
        save();
      },
      note: (id, v) => ((stopOf(id).note = v), save()),
      highlights: (id, v) => ((stopOf(id).edited[album.lang] = structuredClone(v)), save()),
      quiz: (id, v) => {
        stopOf(id).quiz = v;
        view.updateStop(story(), id, true);
        save();
      },
      otherQuiz: (id) => {
        const s = stopOf(id);
        s.quizTurn = (s.quizTurn ?? 0) + 1;
        view.updateStop(story(), id, true);
        save();
      },
      retry: (id) => (failed.delete(id), void lookAll()),
      removePhoto: (id) => {
        album.photos = album.photos.filter((p) => p.id !== id);
        void dropMedia([id]);
        regroup();
      },
      movePhoto: (id) => {
        const p = album.photos.find((x) => x.id === id)!;
        delete p.lat;
        delete p.lon;
        regroup();
        chosen.clear();
        chosen.add(id);
        drawTray();
        tray.scrollIntoView({ block: "center" });
      },
    },
  });
  const stopOf = (id: string) => album.stops.find((s) => s.id === id)!;
  const pins = () => story().stops;

  // Saving is delayed a little so typing doesn't write on every key.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const write = () => {
    clearTimeout(timer);
    timer = undefined;
    album.updated = Date.now();
    return saveAlbum(album).catch(() => say(t("saveFailed"), true));
  };
  const save = () => {
    clearTimeout(timer);
    timer = setTimeout(write, 400);
  };
  const flush = () => {
    if (timer) void write();
  };
  addEventListener("pagehide", flush);

  function regroup(refit = false) {
    album.stops = buildStops(album.photos, album.radius, album.stops);
    view.update(story());
    map.show(pins(), refit);
    drawTray();
    save();
    void measure();
    void lookAll();
  }

  async function lookAll(again = true) {
    looking?.abort();
    const run = (looking = new AbortController());
    const l = album.lang;
    const todo = album.stops.filter((s) => !s.look[l]?.highlights && !failed.has(s.id));
    pending.clear();
    for (const s of todo) pending.add(s.id);
    for (const s of todo) view.updateStop(story(), s.id);
    // Names and highlights come from different services. One failing must not hide the other,
    // and after three failures in a row a service is left alone for now.
    const misses = { name: 0, more: 0 };
    const ask = async <R>(kind: keyof typeof misses, get: () => Promise<R>) => {
      if (misses[kind] >= 3) return undefined;
      try {
        const r = await get();
        misses[kind] = 0;
        return r;
      } catch {
        misses[kind]++;
        return undefined;
      }
    };
    for (const s of todo) {
      const had = s.look[l];
      const [place, more] = await Promise.all([had ?? ask("name", () => placeAt(s, l, run.signal)), ask("more", () => highlightsAt(s, l, run.signal))]);
      if (run.signal.aborted) return;
      const known = album.demo && (!place || !more) ? await demoLook(s, l) : undefined;
      if (run.signal.aborted) return;
      const name = place ?? known;
      if (name) s.look[l] = { name: name.name, country: name.country, highlights: more ?? known?.highlights, lat: s.lat, lon: s.lon };
      if (!s.look[l]?.highlights) failed.add(s.id);
      pending.delete(s.id);
      view.updateStop(story(), s.id);
      map.show(pins(), false);
      save();
    }
    if (todo.length) for (const s of album.stops) view.updateStop(story(), s.id);
    // Busy services usually recover within a minute, so try the gaps once more unasked.
    if (failed.size && again)
      setTimeout(() => {
        if (run.signal.aborted) return;
        failed.clear();
        void lookAll(false);
      }, 50_000);
  }

  // ----- Import -----
  const notice = h("div", { class: "notice", role: "status", hidden: true });
  function say(text: string, bad = false, details: string[] = [], extra?: HTMLElement) {
    notice.hidden = false;
    notice.className = bad ? "notice bad" : "notice";
    const list = details.length > 0 && h("ul", {}, ...details.slice(0, 50).map((d) => h("li", {}, d)));
    notice.replaceChildren(h("p", {}, text), ...(list ? [list] : []), ...(extra ? [extra] : []), h("button", { type: "button", onclick: () => { notice.hidden = true; } }, t("close")));
  }

  async function take(list: File[]) {
    if (importing) return;
    const run: { stop: boolean } = { stop: false };
    importing = run;
    void navigator.storage?.persist?.();
    const sign = (p: { name: string; size: number }) => `${p.name}|${p.size}`;
    const have = new Set(album.photos.map(sign));
    const problems: string[] = [];
    let repeats = 0;
    let full = false;
    const before = album.photos.length;
    const jobs = list.filter((f) => {
      if (!kindOf(f)) return problems.push(`${f.name}: ${t("badType")}`), false;
      if (have.has(sign(f))) return repeats++, false;
      have.add(sign(f));
      return true;
    });
    const bar = h("progress", { max: jobs.length, value: 0 });
    const text = h("p", {}, "");
    const count = (n: number) => ((bar.value = n), (text.textContent = t("reading", { n, total: jobs.length })));
    if (jobs.length) {
      notice.hidden = false;
      notice.className = "notice";
      notice.replaceChildren(text, bar, h("button", { type: "button", onclick: () => (run.stop = true) }, t("cancel")));
      count(0);
    }
    let next = 0;
    let done = 0;
    const worker = async () => {
      while (next < jobs.length && !run.stop && !full) {
        const f = jobs[next++];
        const kind = kindOf(f)!;
        try {
          const r: Read = kind === "video" ? await readVideo(f) : await readImage(f);
          const p: Photo = { id: uid(), kind, name: f.name, size: f.size, w: r.w, h: r.h, ...r.meta, clip: r.clip?.size };
          if (p.t === undefined && p.utc === undefined) {
            p.utc = f.lastModified;
            p.guessed = true;
          }
          try {
            await putMedia(p.id, { s: r.small, l: r.large, v: r.clip });
          } catch {
            full = true;
            break;
          }
          album.photos.push(p);
        } catch (e) {
          const why: Record<string, Key> = { heic: "badHeic", timeout: "timedOut" };
          problems.push(`${f.name}: ${t(why[(e as Error).message] ?? "badFile")}`);
        }
        count(++done);
      }
    };
    await awake(() => Promise.all(Array.from({ length: PARALLEL }, worker)));
    importing = undefined;
    if (gone) return;
    if (!before && album.photos.length) countCreated(album);
    if (full) problems.unshift(t("full"));
    notice.hidden = true;
    if (problems.length) say(t("skipped", { n: list.length - repeats - (album.photos.length - before) }), true, problems);
    else if (repeats) say(t("duplicates", { n: repeats }));
    regroup(true);
  }

  // ----- Photos without a place -----
  const tray = h("section", { class: "tray", hidden: true });
  function drawTray() {
    const lost = album.photos.filter((p) => p.lat === undefined);
    for (const id of chosen) if (!lost.some((p) => p.id === id)) chosen.delete(id);
    tray.hidden = !lost.length;
    empty.hidden = album.stops.length > 0 || !!importing;
    map.setPicking(chosen.size > 0);
    if (!lost.length) return tray.replaceChildren();
    const at = tray.querySelector(".strip")?.scrollLeft ?? 0;
    const results = h("div", { class: "results", role: "status" });
    const field = h("input", { type: "search", id: "place", "aria-label": t("searchFor"), placeholder: t("searchFor"), enterkeyhint: "search" });
    const form = h("form", { class: "find", onsubmit: async (e: Event) => {
      e.preventDefault();
      if (!field.value.trim()) return;
      results.textContent = t("looking");
      try {
        const found = await searchPlaces(field.value.trim(), album.lang);
        results.replaceChildren(...(found.length ? found.map((r) => h("button", { type: "button", onclick: () => placeChosen(r) }, r.label)) : [t("noResults")]));
      } catch {
        results.textContent = t("searchFailed");
      }
    } }, field, h("button", { type: "submit" }, t("search")));
    const strip = h("div", { class: "strip" }, ...lost.map((p) => {
      const img = h("img", { alt: p.name, loading: "lazy" });
      void media(p.id, "s").then((u) => (img.src = u), () => {});
      const b = h("button", { type: "button", "aria-pressed": String(chosen.has(p.id)), onclick: () => {
        if (!chosen.delete(p.id)) chosen.add(p.id);
        drawTray();
      } }, img);
      return b;
    }));
    tray.replaceChildren(
      h("h2", {}, plural(t, "place1", "placeN", lost.length)),
      h("p", {}, chosen.size ? t("placeTap", { n: plural(t, "photos1", "photosN", chosen.size) }) : t("placeHelp")),
      strip,
      h("div", { class: "tray-foot" },
        h("button", { type: "button", class: "link", onclick: () => {
          if (chosen.size === lost.length) chosen.clear();
          else for (const p of lost) chosen.add(p.id);
          drawTray();
        } }, t(chosen.size === lost.length ? "selectNone" : "selectAll")),
      ),
      ...(chosen.size ? [form, results] : [h("p", { class: "hint" }, t("strip"))]),
    );
    strip.scrollLeft = at;
  }
  function placeChosen(p: { lat: number; lon: number }) {
    if (!chosen.size) return;
    for (const x of album.photos) if (chosen.has(x.id)) Object.assign(x, { lat: p.lat, lon: p.lon, manual: true });
    chosen.clear();
    regroup();
    if (!map.map.getBounds().contains([p.lat, p.lon])) map.fit();
  }

  // ----- Export -----
  const size = h("span", { class: "size" }, "");
  const sizeNote = h("p", { class: "hint", role: "status" }, "");
  let measured = 0;
  async function measure() {
    const mine = ++measured;
    size.textContent = "";
    sizeNote.textContent = t("measuring");
    await new Promise((r) => setTimeout(r, 500));
    if (mine !== measured || gone) return;
    const n = await estimate(album, out).catch(() => 0);
    if (mine !== measured) return;
    size.textContent = n ? fileSize(n, album.lang) : "";
    sizeNote.textContent = n ? t("estimate", { size: fileSize(n, album.lang) }) + (n > 80e6 ? `. ${t("big")}` : "") : "";
  }
  let making: AbortController | undefined;
  async function doExport(format: "html" | Format = "html", o = out) {
    if (making) return;
    if (!album.stops.length && format !== "trailbook") return void say(t("empty"));
    const stop = (making = new AbortController());
    exportButton.disabled = moreButton.disabled = true;
    const bar = h("progress", { max: 1, value: 0 });
    const text = h("p", {}, t("making", { n: 0 }));
    notice.hidden = false;
    notice.className = "notice";
    notice.replaceChildren(text, bar, ...(format === "html" ? [] : [h("button", { type: "button", onclick: () => stop.abort() }, t("cancel"))]));
    const progress = (n: number, total: number) => {
      bar.max = total;
      bar.value = n;
      text.textContent = format === "html" ? t("exporting", { n, total }) : t(format === "mp4" ? "makingFilm" : "making", { n: Math.floor((n / total) * 100) });
    };
    try {
      // Finish lookups first, so the file has the same place information as the app.
      while (pending.size && !gone) {
        stop.signal.throwIfAborted();
        await new Promise((r) => setTimeout(r, 300));
      }
      const s = story();
      const { blob, common } = await awake(async () => (format === "html" ? { blob: await exportPage(album, s, o, progress), common: true } : makeFormat(format, album, s, progress, stop.signal)));
      if (gone) return;
      const name = fileName(s.title, format);
      const url = URL.createObjectURL(blob);
      const a = h("a", { href: url, download: name });
      document.body.append(a);
      a.click();
      a.remove();
      countExport(album, format);
      setTimeout(() => URL.revokeObjectURL(url), 120_000);
      say(t(common ? "exported" : "otherFilm", { name, size: fileSize(blob.size, album.lang) }), false, [], shareButton(new File([blob], name, { type: blob.type })));
      return { file: name, bytes: blob.size };
    } catch (e) {
      const why = (e as Error)?.message;
      if (stop.signal.aborted) notice.hidden = true;
      else say(t(format === "html" ? "exportFailed" : why === "noFilm" || why === "tooBig" ? why : "makeFailed"), true);
    } finally {
      making = undefined;
      exportButton.disabled = moreButton.disabled = false;
    }
  }
  /** On phones, sharing is the way to put a video or picture into the gallery or a chat. */
  function shareButton(file: File) {
    if (!navigator.maxTouchPoints || !navigator.canShare?.({ files: [file] })) return undefined;
    return h("button", { type: "button", onclick: () => void navigator.share({ files: [file] }).catch(() => {}) }, t("share"));
  }
  function chooseFormat() {
    const box = h("dialog", { class: "formats", "aria-label": t("otherFormats") },
      h("div", { class: "formats-top" }, h("h2", {}, t("otherFormats")), h("button", { type: "button", onclick: () => box.close() }, t("close"))),
      ...FORMATS.map((f) => h("button", { type: "button", class: "format", "data-format": f.id, onclick: () => (box.close(), void doExport(f.id)) }, h("strong", {}, t(f.name)), h("span", {}, t(f.hint)))));
    box.addEventListener("click", (e) => e.target === box && box.close());
    box.addEventListener("close", () => box.remove());
    document.body.append(box);
    box.showModal();
  }
  const exportButton = h("button", { type: "button", class: "export", onclick: () => void doExport() });
  const moreButton = h("button", { type: "button", class: "export-more", onclick: chooseFormat });

  // ----- Page -----
  function changeLang(l: Lang) {
    album.lang = l;
    setLang(l);
    failed.clear();
    map.setLang(l, t);
    drawChrome();
    view.update(story());
    regroup();
  }
  const bar = h("div", { class: "bar" });
  const empty = h("p", { class: "empty" });
  const settings = h("section", { class: "settings" });
  const whole = h("button", { type: "button", class: "map-all", onclick: (e: Event) => (e.stopPropagation(), map.fit()) });
  function drawChrome() {
    whole.textContent = t("showAll");
    document.title = `${album.title || t("untitled")} · Trailbook`;
    mapEl.setAttribute("aria-label", t("map"));
    exportButton.replaceChildren(t("export"), size);
    moreButton.setAttribute("aria-label", t("otherFormats"));
    moreButton.title = t("otherFormats");
    empty.textContent = t("empty");
    bar.replaceChildren(
      h("button", { type: "button", class: "wordmark", title: t("back"), "aria-label": `Trailbook, ${t("back")}`, onclick: () => void home() }, h("img", { src: "/icon.svg", alt: "", width: 36, height: 36 }), h("span", {}, "Trailbook")),
      langPicker(changeLang),
      h("div", { class: "exports" }, exportButton, moreButton),
    );
    const radio = (id: string, label: string, options: [string, string][], now: string, pick: (v: string) => void) =>
      h("fieldset", {}, h("legend", {}, label), ...options.map(([v, text]) => h("label", { class: "choice" }, h("input", { type: "radio", name: id, value: v, checked: v === now, onchange: () => pick(v) }), h("span", {}, text))));
    const clips = h("input", { type: "checkbox", id: "clips", checked: out.clips, onchange: () => ((out.clips = clips.checked), void measure()) });
    const danger = h("div", { class: "danger" });
    const ask = () => danger.replaceChildren(h("button", { type: "button", class: "link", onclick: () => danger.replaceChildren(h("p", {}, t("confirmDelete")), h("button", { type: "button", onclick: ask }, t("cancel")), h("button", { type: "button", class: "red", onclick: async () => {
      clearTimeout(timer);
      timer = undefined;
      gone = true;
      if (importing) importing.stop = true;
      await deleteAlbum(album).catch(() => {});
      void home();
    } }, t("yesDelete"))) }, t("deleteAlbum")));
    ask();
    settings.replaceChildren(
      h("h2", {}, t("settings")),
      h("div", { class: "cols" },
        h("div", {}, filePicker("photos", t("add"), "main", (f) => void take(f)),
          radio("radius", t("stopSize"), [["0", t("auto")], ["400", t("near")], ["1500", t("town")], ["15000", t("region")]], String(album.radius), (v) => ((album.radius = +v), regroup(true)))),
        h("div", {},
          radio("quality", t("quality"), (Object.keys(PRESETS) as Quality[]).map((q) => [q, t(q)]), out.quality, (v) => ((out.quality = v as Quality), void measure())),
          h("label", { class: "choice" }, clips, h("span", {}, t("clips"))),
          sizeNote,
          h("button", { type: "button", class: "link", onclick: chooseFormat }, t("otherFormats"))),
      ),
      danger,
    );
  }
  drawChrome();
  mapWrap.append(tray);
  app.replaceChildren(bar, notice, h("main", { class: "album" }, view.el, empty, settings));
  mapEl.append(whole);
  scrollTo(0, 0);
  onFiles = (f) => void take(f);
  leave = () => {
    gone = true;
    making?.abort();
    looking?.abort();
    if (importing) importing.stop = true;
    flush();
    removeEventListener("pagehide", flush);
    view.destroy();
    map.map.remove();
  };
  setOpenAlbum({
    read: () => ({ album, story: story(), busy: !!importing || pending.size > 0, message: notice.hidden ? undefined : [...notice.querySelectorAll("p, li")].map((x) => x.textContent).join(" ") }),
    edit: (c) => {
      if (c.title !== undefined) album.title = c.title;
      const s = c.stop ? album.stops[c.stop - 1] : undefined;
      if (s) {
        if (c.name !== undefined) s.name = c.name.trim() || undefined;
        if (c.note !== undefined) s.note = c.note;
        if (c.quiz !== undefined) s.quiz = c.quiz;
      }
      if (c.language && c.language !== album.lang) return changeLang(c.language);
      drawChrome();
      view.update(story());
      map.show(pins(), false);
      save();
    },
    place: (ids, p) => {
      chosen.clear();
      for (const id of ids) chosen.add(id);
      placeChosen(p);
    },
    save: async (o) => {
      const done = await doExport(o.format ?? "html", { quality: o.quality ?? out.quality, clips: o.clips ?? out.clips });
      if (!done) throw new Error(notice.textContent ?? "The export did not finish.");
      return done;
    },
  });
  drawTray();
  map.show(pins(), true);
  if (files.length) void take(files);
  else {
    void measure();
    void lookAll();
  }
}

function kindOf(f: File): "image" | "video" | undefined {
  const ext = f.name.toLowerCase().split(".").pop() ?? "";
  if (/^image\/(jpeg|png|webp|hei[cf])$/.test(f.type) || /^(jpe?g|png|webp|hei[cf])$/.test(ext)) return "image";
  if (/^video\/(mp4|webm|quicktime|x-m4v)$/.test(f.type) || /^(mp4|m4v|webm|mov)$/.test(ext)) return "video";
  return undefined;
}

/** The demo carries its own place texts, so it also works when the lookup services don't. */
async function demoLook(s: { lat: number; lon: number }, l: Lang) {
  try {
    const all: { lat: number; lon: number; text: Record<Lang, { name: string; country: string; highlights: { title: string; text: string; url: string }[] }> }[] = await (await fetch("/demo/places.json")).json();
    const near = all.find((p) => distance(p, s) < 1200);
    return near && { ...near.text[l], lat: s.lat, lon: s.lon };
  } catch {
    return undefined;
  }
}

// ---------- Dropping files anywhere ----------
let onFiles: (f: File[]) => void = () => {};
addEventListener("dragover", (e) => {
  if (!e.dataTransfer?.types.includes("Files")) return;
  e.preventDefault();
  document.body.classList.add("dropping");
});
addEventListener("dragleave", (e) => !e.relatedTarget && document.body.classList.remove("dropping"));
addEventListener("drop", (e) => {
  document.body.classList.remove("dropping");
  const files = [...(e.dataTransfer?.files ?? [])];
  if (!files.length) return;
  e.preventDefault();
  const album = files.find(isAlbumFile);
  if (album) void (leave ? home() : Promise.resolve()).then(() => openFile(album));
  else onFiles(files);
});

setLang(lang);
offerToAgents();
void home();
