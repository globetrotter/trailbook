import { agentHere } from "./count";
import type { Quality } from "./exporter";
import { FORMATS, type Format } from "./formats";
import { searchPlaces } from "./lookup";
import { type Album, LANGS, type Lang, type OwnQuiz, type Story } from "./types";

// What an AI agent can do on this page: in a browser with WebMCP through document.modelContext,
// and anywhere else through window.trailbook. Files can only come in through the page's file field,
// so photos take the same way as when a person picks them, and stay in the browser.

export interface Changes { title?: string; language?: Lang; stop?: number; name?: string; note?: string; quiz?: OwnQuiz }
/** The open album, as the page hands it to the agent. */
export interface OpenAlbum {
  read(): { album: Album; story: Story; busy: boolean; message?: string };
  edit(c: Changes): void;
  place(photoIds: string[], at: { lat: number; lon: number }): void;
  save(o: { format?: "html" | Format; quality?: Quality; clips?: boolean }): Promise<{ file: string; bytes: number }>;
}
let open: OpenAlbum | undefined;
export const setOpenAlbum = (a?: OpenAlbum) => (open = a);
function current() {
  if (!open) throw new Error("No album is open. Put the photos into the page's file field (input#photos) first.");
  return open;
}

type Input = Record<string, any>;
const text = (v: unknown, name: string, max: number) => {
  if (typeof v !== "string" || v.length > max) throw new Error(`${name} must be a text of at most ${max} characters.`);
  return v;
};

function status({ stop }: Input = {}) {
  if (!open) return { page: "start", next: "Put the photos and clips into the page's file field (input#photos). That opens a new album. Then call this again until busy is false." };
  const { album, story, busy, message } = open.read();
  const names = new Map(album.photos.map((p) => [p.id, p.name]));
  if (stop !== undefined) {
    const s = story.stops[Number(stop) - 1];
    if (!s) throw new Error(`There is no stop ${stop}. The album has ${story.stops.length}.`);
    return {
      stop: Number(stop), name: s.name, country: s.country, dates: s.dates, note: s.note, lat: s.lat, lon: s.lon,
      photos: s.photos.map((p) => ({ file: names.get(p.id), taken: p.when })),
      nearby: s.highlights,
      quiz: s.quiz?.ask,
    };
  }
  return {
    page: "album", busy, message,
    title: story.title, language: story.lang, dates: story.dates,
    stops: story.stops.map((s, i) => ({ stop: i + 1, name: s.name, dates: s.dates, photos: s.photos.length, note: !!s.note.trim(), ...(s.failed ? { lookupFailed: true } : {}) })),
    withoutPlace: album.photos.filter((p) => p.lat === undefined).map((p) => p.name),
  };
}

function edit(c: Input) {
  const album = current();
  const { story } = album.read();
  const out: Changes = {};
  if (c.title !== undefined) out.title = text(c.title, "title", 200);
  if (c.language !== undefined) {
    if (!LANGS.includes(c.language)) throw new Error(`language must be one of ${LANGS.join(", ")}.`);
    out.language = c.language;
  }
  if (c.name !== undefined) out.name = text(c.name, "name", 200);
  if (c.note !== undefined) out.note = text(c.note, "note", 5000);
  if (c.quiz !== undefined)
    out.quiz = c.quiz === "off" ? "off" : { ask: text(c.quiz?.ask, "quiz.ask", 300), right: text(c.quiz?.right, "quiz.right", 200), wrong: [c.quiz?.wrong].flat().slice(0, 2).map((w: unknown) => text(w, "quiz.wrong", 200)) };
  if (out.name !== undefined || out.note !== undefined || out.quiz !== undefined) {
    if (!story.stops[Number(c.stop) - 1]) throw new Error(`stop must be a number from 1 to ${story.stops.length}.`);
    out.stop = Number(c.stop);
  }
  album.edit(out);
  return { done: true };
}

async function place(c: Input) {
  const page = current();
  const { album } = page.read();
  const files = [c.files ?? []].flat() as string[];
  const ids = album.photos.filter((p) => files.includes(p.name)).map((p) => p.id);
  const missing = files.filter((f) => !album.photos.some((p) => p.name === f));
  if (!ids.length || missing.length) throw new Error(`Not in this album: ${missing.join(", ") || "no file named"}.`);
  let at = { lat: Number(c.lat), lon: Number(c.lon), label: "" };
  if (c.place !== undefined) {
    const found = (await searchPlaces(text(c.place, "place", 200), album.lang))[0];
    if (!found) throw new Error(`Nothing found for "${c.place}". Try another spelling, or give lat and lon.`);
    at = found;
  } else if (c.lat == null || c.lon == null || !(Math.abs(at.lat) <= 90 && Math.abs(at.lon) <= 180)) throw new Error("Give either place, or lat and lon.");
  page.place(ids, at);
  return { placed: ids.length, at: at.label || `${at.lat}, ${at.lon}`, note: "Stops may have new numbers now. Read the status again." };
}

const KINDS = ["html", ...FORMATS.map((f) => f.id)];
function save(c: Input = {}) {
  if (c.quality !== undefined && !["small", "medium", "large"].includes(c.quality)) throw new Error("quality must be small, medium or large.");
  if (c.format !== undefined && !KINDS.includes(c.format)) throw new Error(`format must be one of ${KINDS.join(", ")}.`);
  const page = current();
  if (page.read().busy) throw new Error("The album is still being prepared. Wait until busy is false in the status.");
  return page.save({ format: c.format, quality: c.quality, clips: c.clips });
}

const str = (description: string) => ({ type: "string", description });
const num = (description: string) => ({ type: "number", description });
const tools = [
  {
    name: "album_status",
    description: "Read the open photo album: title, stops in travel order, photos that still need a place, and whether the page is still busy. Give a stop number to read its photos, note and nearby sights. Also says how to start when no album is open.",
    inputSchema: { type: "object", properties: { stop: num("Number of a stop, to read it in detail") } },
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: status,
  },
  {
    name: "edit_album",
    description: "Write the story: change the album's title or language, or the name, note or quiz question of one stop. Only write what the owner told you or what the photos show.",
    inputSchema: { type: "object", properties: {
      title: str("New album title"),
      language: { type: "string", enum: LANGS, description: "Language of the album's own texts" },
      stop: num("Number of the stop that name, note and quiz belong to"),
      name: str("New name of the stop; empty goes back to the looked-up name"),
      note: str("Text of the stop, plain text"),
      quiz: { description: "\"off\", or an object with ask, right and wrong (one or two wrong answers)", anyOf: [{ type: "string", enum: ["off"] }, { type: "object", properties: { ask: str("Question"), right: str("Correct answer"), wrong: { type: "array", items: { type: "string" }, maxItems: 2 } }, required: ["ask", "right", "wrong"] }] },
    } },
    execute: edit,
  },
  {
    name: "place_photos",
    description: "Put photos on the map, for example those listed under withoutPlace in the album status. Don't guess: ask the owner when you are not sure where a photo was taken.",
    inputSchema: { type: "object", properties: {
      files: { type: "array", items: { type: "string" }, description: "File names as shown in the album status" },
      place: str("Name of the place, such as \"Trastevere, Rome\""),
      lat: num("Latitude, instead of place"),
      lon: num("Longitude, instead of place"),
    }, required: ["files"] },
    annotations: { untrustedContentHint: true },
    execute: place,
  },
  {
    name: "export_album",
    description: "Save the finished album as one file in the browser's downloads folder: an HTML page, or another format. The file contains the photos and where they were taken. Let the owner decide who gets it.",
    inputSchema: { type: "object", properties: {
      format: { type: "string", enum: KINDS, description: "html by default. pdf is a photo book, mp4 a short video, jpg one picture to share, trailbook a copy that can be opened and edited again, gpx and kml only the route" },
      quality: { type: "string", enum: ["small", "medium", "large"], description: "Photo size in the html: small for sending, medium by default, large for big screens" },
      clips: { type: "boolean", description: "Include video clips in the html; true by default" },
    } },
    execute: save,
  },
];

/** Lets the anonymous counts tell albums made by agents from those made by people. */
const byAgent = <A extends unknown[], R>(run: (...a: A) => R) => (...a: A) => {
  agentHere();
  return run(...a);
};

export function offerToAgents() {
  (window as any).trailbook = { status: byAgent(status), edit: byAgent(edit), place: byAgent(place), save: byAgent(save) };
  const context = (document as any).modelContext;
  if (!context?.registerTool) return;
  for (const tool of tools)
    try {
      // Newer browsers return a promise, older ones nothing.
      void Promise.resolve(context.registerTool({ ...tool, execute: byAgent(tool.execute as (c: Input) => unknown) })).catch(() => {});
    } catch {
      // Still an experiment in browsers: the page works without it.
    }
}
