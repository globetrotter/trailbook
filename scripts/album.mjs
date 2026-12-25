// Makes an album from a folder of photos, without anyone clicking. For AI agents and scripts.
// It runs this app in a hidden browser on this computer, so the photos stay here.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

/** Where finished albums are counted, as anonymous totals. See web/api/index.php. */
const COUNT = process.env.TRAILBOOK_COUNT || "https://trailbook.tothgati.de/api/count";

const USAGE = `Usage: node scripts/album.mjs <folder or files> [options]

Without --out it only reads the photos and prints what it found, as JSON.

  --out album.html     write the finished album to this file. The ending chooses the format:
                       .html page, .pdf photo book, .mp4 short video, .jpg share image,
                       .trailbook copy that can be opened and edited again, .gpx or .kml route.
                       Repeat --out for several files.
  --edits edits.json   title, places and texts to put in (see below)
  --title "Rome"       title of the album
  --lang en|de|hu      language of the album (default en)
  --quality small|medium|large   photo size in the .html (default medium)
  --no-clips           leave video clips out of the .html
  --no-count           don't report the finished album to Trailbook's anonymous count

edits.json, every part optional:
{
  "title": "Rome in May",
  "places": [{ "photos": ["IMG_1.jpg"], "place": "Trastevere, Rome" }, { "photos": ["IMG_2.jpg"], "lat": 41.89, "lon": 12.49 }],
  "stops": [{ "photo": "IMG_3.jpg", "name": "Our favourite square", "note": "We came back every evening.",
              "quiz": { "ask": "What did we eat here?", "right": "Pizza", "wrong": ["Soup", "Sushi"] } }]
}
A stop is named by any photo in it. "quiz": "off" leaves the question out.

It needs Chrome, Edge or Chromium. Set CHROME to its path if it isn't found.

A run that writes an album tells ${COUNT} only that the script wrote one and in which formats.
--no-count or TRAILBOOK_COUNT=off switches that off. TRAILBOOK_COUNT can also hold another address.`;

const stop = (why) => {
  console.error(why);
  process.exit(1);
};
let args;
try {
  args = parseArgs({ allowPositionals: true, options: {
    out: { type: "string", multiple: true }, edits: { type: "string" }, title: { type: "string" }, lang: { type: "string", default: "en" },
    quality: { type: "string", default: "medium" }, "no-clips": { type: "boolean" }, "no-count": { type: "boolean" }, help: { type: "boolean", short: "h" },
  } });
} catch (e) {
  stop(`${e.message}\n\n${USAGE}`);
}
const { values: o, positionals } = args;
if (o.help) {
  console.log(USAGE);
  process.exit(0);
}
if (!positionals.length) stop(USAGE);
if (!["en", "de", "hu"].includes(o.lang)) stop("--lang must be en, de or hu.");
if (!["small", "medium", "large"].includes(o.quality)) stop("--quality must be small, medium or large.");
const FORMATS = ["html", "pdf", "mp4", "jpg", "trailbook", "gpx", "kml"];
const formatOf = (file) => file.toLowerCase().replace(/\.htm$/, ".html").replace(/\.jpeg$/, ".jpg").split(".").pop();
for (const f of o.out ?? []) if (!f.includes(".") || !FORMATS.includes(formatOf(f))) stop(`--out must end in ${FORMATS.map((x) => `.${x}`).join(", ")}.`);

const PHOTO = /\.(jpe?g|png|webp|hei[cf]|mp4|m4v|webm|mov)$/i;
const files = positionals.flatMap((p) => {
  if (!existsSync(p)) stop(`${p} does not exist.`);
  if (!statSync(p).isDirectory()) return [resolve(p)];
  return readdirSync(p, { recursive: true }).map(String).filter((f) => PHOTO.test(f) && !/(^|[\\/])\./.test(f)).sort().map((f) => resolve(p, f));
});
if (!files.length) stop("There are no photos or clips here that Trailbook can read (JPEG, PNG, WebP, HEIC, MP4, WebM, MOV).");
let edits = {};
if (o.edits)
  try {
    edits = JSON.parse(readFileSync(o.edits, "utf8"));
  } catch (e) {
    stop(`${o.edits} could not be read: ${e.message}`);
  }

/** Says that an album was made, and nothing about it. Never in the way: without a network it is simply not counted. */
async function countAlbum() {
  const demo = fileURLToPath(new URL("../public/demo/", import.meta.url));
  if (o["no-count"] || COUNT === "off" || process.env.CI || process.env.DO_NOT_TRACK === "1" || files.every((f) => f.startsWith(demo))) return;
  const formats = [...new Set(o.out.map(formatOf))].join(",");
  const sent = await fetch(COUNT, { method: "POST", body: new URLSearchParams({ event: "script", formats }), signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false);
  if (sent) console.error("Counted anonymously as one album made with the script. --no-count switches that off.");
}

const server = fileURLToPath(new URL("../dist/trailbook.mjs", import.meta.url));
if (!existsSync(server)) stop("Build Trailbook first: npm install && npm run build");
const { chromium } = await import("playwright-core").catch(() => stop("Run npm install first."));

const port = await new Promise((ok) => {
  const s = createServer().listen(0, "127.0.0.1", () => {
    const { port } = s.address();
    s.close(() => ok(port));
  });
});
const app = spawn(process.execPath, [server], { env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "inherit"] });
const profile = mkdtempSync(join(tmpdir(), "trailbook-"));
let browser;
const tidy = async () => {
  await browser?.close().catch(() => {});
  app.kill();
  // The hidden browser kept copies of the photos here.
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
};
process.once("SIGINT", () => void tidy().then(() => process.exit(130)));

async function openBrowser() {
  const options = { headless: true, acceptDownloads: true, args: ["--enable-unsafe-swiftshader"] };
  const places = process.env.CHROME ? [{ executablePath: process.env.CHROME }] : [{ channel: "chrome" }, { channel: "msedge" }, {}, ...["/usr/bin/chromium", "/usr/bin/chromium-browser"].map((executablePath) => ({ executablePath }))];
  let last;
  for (const where of places)
    try {
      return await chromium.launchPersistentContext(profile, { ...options, ...where });
    } catch (e) {
      last = e;
    }
  throw new Error(`No browser could be started. Install Chrome, or set CHROME to the path of a Chrome or Chromium.\n${String(last?.message).split("\n")[0]}`);
}

try {
  await new Promise((ok, fail) => {
    app.stdout.once("data", ok);
    app.once("exit", () => fail(new Error("Trailbook could not start.")));
  });
  browser = await openBrowser();
  const page = await browser.newPage();
  await page.addInitScript((l) => localStorage.setItem("lang", l), o.lang);
  await page.goto(`http://127.0.0.1:${port}/`);
  const ask = (name, input) => page.evaluate(([n, i]) => window.trailbook[n](i), [name, input]);
  const settled = async () => {
    for (;;) {
      const s = await ask("status");
      if (s.page === "album" && !s.busy) return s;
      await new Promise((r) => setTimeout(r, 300));
    }
  };
  const details = async (s) => Promise.all(s.stops.map((x) => ask("status", { stop: x.stop })));

  console.error(`Reading ${files.length} files and looking up their places. Large trips take a few minutes.`);
  await page.locator("input#photos").setInputFiles(files);
  let now = await settled();
  const skipped = now.message;

  for (const { photos, ...at } of edits.places ?? []) await ask("place", { files: photos, ...at });
  if (edits.places?.length) now = await settled();
  const title = o.title ?? edits.title;
  if (title !== undefined) await ask("edit", { title });
  if (edits.stops?.length) {
    const all = await details(now);
    for (const { photo, ...change } of edits.stops) {
      const at = all.find((s) => s.photos.some((p) => p.file === photo));
      if (!at) throw new Error(`edits.stops: ${photo} is not on any stop. It needs a place first, or the name is wrong.`);
      await ask("edit", { ...change, stop: at.stop });
    }
  }
  now = await settled();
  const report = { title: now.title, language: now.language, dates: now.dates, stops: await details(now), withoutPlace: now.withoutPlace };
  if (skipped) report.skipped = skipped;
  if (o.out?.length) {
    if (!now.stops.length) throw new Error(`No photo has a place, so there is no album to write. Give the places under "places" in --edits: ${now.withoutPlace.join(", ")}`);
    console.error("Writing the album.");
    report.files = [];
    for (const out of o.out) {
      // If saving fails, no download ever comes, so don't wait for one then.
      const download = page.waitForEvent("download", { timeout: 0 });
      download.catch(() => {});
      const saved = await ask("save", { format: formatOf(out), quality: o.quality, clips: !o["no-clips"] });
      await (await download).saveAs(resolve(out));
      report.files.push({ file: resolve(out), bytes: saved.bytes });
    }
    await countAlbum();
  }
  console.log(JSON.stringify(report, null, 2));
} catch (e) {
  console.error(e.message.replace(/^page\.evaluate: (Error: )?/, "").split("\n    at ")[0]);
  process.exitCode = 1;
} finally {
  await tidy();
}
