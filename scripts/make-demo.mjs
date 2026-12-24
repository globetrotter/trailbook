// Draws the demo trip's pictures and writes them with real metadata, so the demo goes
// through the same import as a person's own photos.
// Needs Chrome (CHROME_PATH), ffmpeg, and Python with pillow, pillow-heif and piexif (PYTHON).
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const out = "public/demo";
mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), "demo-"));
const C = { ink: "#2f0d36", tom: "#c4281c", saf: "#ffb81c", jade: "#00665c", mag: "#a8124c", sky: "#f7a072", cream: "#fff1d6", sea: "#1b8f8a", rose: "#e4576b", clay: "#dd7a3c" };
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("");
const sky = (a, b) => `<defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="1600" height="1200" fill="url(#g)"/>`;
const sun = (x, y, r, c = C.saf) => `<circle cx="${x}" cy="${y}" r="${r * 1.35}" fill="${c}" opacity=".3"/><circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const win = (x, y, w, h, lit) => `<path d="M${x} ${y + h}V${y + w / 2}a${w / 2} ${w / 2} 0 0 1 ${w} 0V${y + h}z" fill="${lit ? C.saf : C.ink}"/>`;
const house = (x, y, w, h, c, roof = C.tom) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/><path d="M${x - 10} ${y}h${w + 20}l-24-34h${-w + 28}z" fill="${roof}"/>${many(Math.floor(h / 100), (r) => many(Math.floor(w / 70), (k) => win(x + 22 + k * 70, y + 26 + r * 100, 30, 50, rnd() > 0.6)))}`;
const pine = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-9 0h18l-5-230h-8z" fill="${C.ink}"/><ellipse cy="-250" rx="150" ry="52" fill="${C.jade}"/><ellipse cy="-282" rx="104" ry="40" fill="#0b7f6f"/></g>`;
const person = (x, y, s, dress) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-14-6h10v-60h8v60h10v-70h-28z" fill="#7a3a22"/><path d="M-40-60q8-90 24-108h32q16 18 24 108z" fill="${dress}"/><circle cy="-196" r="24" fill="#8a4528"/><ellipse cy="-208" rx="54" ry="12" fill="${C.saf}"/><path d="M-26-210q26-46 52 0z" fill="${C.saf}"/></g>`;
const colours = [C.saf, C.clay, C.rose, C.cream, C.sky, "#f2c26b"];

const scenes = {
  trastevere: () => sky("#f7a072", "#ffdf9e") + sun(1180, 330, 120, "#fff1d6") + many(6, (i) => house(i * 280 - 40, 330 + (i % 3) * 70, 262, 760, colours[i])) + `<rect y="1030" width="1600" height="170" fill="#7b3a4a"/>` + many(4, (i) => `<path d="M${150 + i * 400} 940h120l-60-90z" fill="${i % 2 ? C.tom : C.jade}"/><rect x="${206 + i * 400}" y="900" width="8" height="150" fill="${C.ink}"/><ellipse cx="${210 + i * 400}" cy="1010" rx="60" ry="14" fill="${C.cream}"/>`) + person(800, 1130, 1.15, C.mag),
  fountain: () => sky("#3b1a55", "#e4576b") + sun(330, 260, 70, "#fff1d6") + `<rect x="180" y="330" width="1240" height="620" fill="#f2c26b"/>` + many(6, (i) => `<rect x="${230 + i * 210}" y="380" width="40" height="560" fill="#fff1d6"/>` + (i < 5 ? win(300 + i * 210, 480, 110, 330, i % 2) : "")) + `<path d="M150 330h1300l-650-170z" fill="#dd7a3c"/><ellipse cx="800" cy="1000" rx="640" ry="120" fill="#fff1d6"/><ellipse cx="800" cy="985" rx="580" ry="92" fill="${C.sea}"/><path d="M790 960v-280h20v280z" fill="#fff1d6"/><ellipse cx="800" cy="800" rx="210" ry="38" fill="#fff1d6"/>` + many(9, (i) => `<path d="M800 690q${(i - 4) * 50}-90 ${(i - 4) * 90} 270" fill="none" stroke="#c9f0ec" stroke-width="7"/>`),
  colosseum: () => sky("#f0634a", "#ffcf6b") + sun(1230, 380, 130, "#fff1d6") + [0, 1, 2].map((r) => `<path d="M${170 + r * 14} ${860 - r * 170}q630 ${130 - r * 14} ${1260 - r * 28 - (r === 2 ? 420 : 0)} ${r === 2 ? 60 : 0}v-170q-630 ${120} ${-(1260 - r * 28 - (r === 2 ? 420 : 0))} ${r === 2 ? -40 : 0}z" fill="${["#dd7a3c", "#ea9450", "#f5b06a"][r]}"/>` + many(r === 2 ? 8 : 12, (i) => { const k = (i + 0.5) / 12; return win(205 + r * 14 + i * 101, 722 - r * 170 + Math.sin(k * Math.PI) * 62, 58, 112, false); })).join("") + `<path d="M0 880q800 150 1600 0v320H0z" fill="#7a8f3a"/>` + pine(160, 1060, 1.5) + pine(1480, 1090, 1.8) + pine(1290, 990, 0.9),
  gelato: () => sky("#ffb81c", "#ffdf9e") + many(7, (i) => `<rect x="${i * 240 - 30}" width="120" height="250" fill="${i % 2 ? C.tom : C.tom}"/>`) + `<path d="M0 250${many(14, () => "q60 70 120 0")}V0H0z" fill="${C.tom}" opacity=".35"/><path d="M620 640h360l-180 480z" fill="#dd7a3c"/>` + many(6, (i) => `<path d="M${650 + i * 55} 640l${130 - i * 45} 400M${950 - i * 55} 640l${-130 + i * 45} 400" stroke="#a84f1e" stroke-width="6"/>`) + `<circle cx="690" cy="560" r="135" fill="${C.rose}"/><circle cx="910" cy="560" r="135" fill="#8bb84a"/><circle cx="800" cy="410" r="145" fill="${C.cream}"/><path d="M880 290l110-150 40 26-90 160z" fill="#a84f1e"/>`,
  naples: () => sky("#2a7f8f", "#ffd98f") + `<path d="M260 700l380-360q50-34 90 8l70 26q40-50 100-4l420 330z" fill="#7b3a6a"/><path d="M640 340q50-34 90 8l70 26q40-50 100-4l60 48-120 40-90-30-110 20z" fill="${C.rose}"/><rect y="690" width="1600" height="510" fill="${C.sea}"/>` + many(26, () => `<rect x="${rnd() * 1600}" y="${720 + rnd() * 440}" width="${60 + rnd() * 120}" height="6" fill="#c9f0ec" opacity=".6"/>`) + many(8, (i) => house(i * 130 - 30, 640 + (i % 3) * 34, 122, 230, colours[i % 6])) + `<path d="M0 860h1040l60 340H0z" fill="${C.ink}"/><path d="M1130 960h330l-50 90h-220z" fill="${C.tom}"/><path d="M1290 950V690l130 230z" fill="#fff"/><path d="M1275 950V740l-90 180z" fill="${C.saf}"/>`,
  pizza: () => `<rect width="1600" height="1200" fill="${C.jade}"/>` + many(8, (i) => many(6, (k) => ((i + k) % 2 ? `<rect x="${i * 200}" y="${k * 200}" width="200" height="200" fill="#0b7f6f"/>` : ""))) + `<circle cx="800" cy="610" r="520" fill="#fff"/><circle cx="800" cy="610" r="470" fill="#dd9a4a"/><circle cx="800" cy="610" r="400" fill="${C.tom}"/>` + many(13, () => { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 330; return `<ellipse cx="${800 + Math.cos(a) * r}" cy="${610 + Math.sin(a) * r}" rx="${50 + rnd() * 30}" ry="${40 + rnd() * 26}" fill="#fff6e0"/>`; }) + many(7, () => { const a = rnd() * 6.28, r = rnd() * 280, x = 800 + Math.cos(a) * r, y = 610 + Math.sin(a) * r; return `<path transform="rotate(${rnd() * 360} ${x} ${y})" d="M${x - 60} ${y}q60-54 120 0q-60 54-120 0z" fill="#3f8a34"/>`; }),
  pompeii: () => sky("#e4576b", "#ffd98f") + `<path d="M330 760l330-370q60-40 110 6l60 20q50-44 110 6l330 338z" fill="#5a2a63"/>` + sun(1330, 260, 90) + `<path d="M0 760h1600v440H0z" fill="#c98a4b"/><path d="M640 760h320l360 440H280z" fill="#f0c98a"/>` + many(9, (i) => { const s = i % 2, k = Math.floor(i / 2), x = s ? 1010 + k * 150 : 560 - k * 150, h = 240 + k * 90; return `<g fill="#fff1d6"><rect x="${x - 22 - k * 4}" y="${790 + k * 70 - h}" width="${44 + k * 8}" height="${h}"/><rect x="${x - 36 - k * 5}" y="${776 + k * 70 - h}" width="${72 + k * 10}" height="22"/><rect x="${x - 36 - k * 5}" y="${780 + k * 70}" width="${72 + k * 10}" height="24"/></g>`; }) + person(800, 1120, 1.2, C.jade),
  fresco: () => `<rect width="1600" height="1200" fill="#a5231a"/><rect x="60" y="60" width="1480" height="1080" fill="none" stroke="${C.saf}" stroke-width="14"/><rect x="100" y="100" width="1400" height="1000" fill="${C.ink}"/><rect x="140" y="140" width="1320" height="920" fill="#c4281c"/>` + many(5, (i) => `<g transform="translate(${290 + i * 255} 900)"><path d="M-60 0q-10-240 30-300h60q40 60 30 300z" fill="${[C.saf, C.jade, C.cream, C.mag, "#e98b3a"][i]}"/><circle cy="-350" r="44" fill="#dba06a"/><path d="M-46-360q46-70 92 0q-46-22-92 0z" fill="${C.ink}"/><path d="M20-260q90-${40 + i * 14} 110-${110 + (i % 2) * 40}" stroke="#dba06a" stroke-width="22" fill="none" stroke-linecap="round"/></g>`) + `<rect x="140" y="900" width="1320" height="160" fill="#7a8f3a"/>` + many(22, (i) => `<path d="M${150 + i * 60} 180q30 50 60 0" stroke="${C.saf}" stroke-width="8" fill="none"/>`),
  positano: () => sky("#ffb35c", "#ffe3a8") + sun(1290, 250, 110, "#fff1d6") + `<path d="M0 90q300-60 520 260t560 520H0z" fill="#5c7d3a"/><rect y="870" width="1600" height="330" fill="${C.sea}"/>` + many(6, (r) => many(6 - Math.floor(r * 0.35) + (r > 2 ? 1 : 0), (i) => house(i * 150 - 20 + (r % 2) * 44, 270 + r * 104 + i * (34 - r * 4), 134, 130, colours[(i * 5 + r * 3) % 6], i % 3 ? C.cream : C.tom))) + `<path d="M0 960q500-50 1020 50l140 190H0z" fill="#f2c26b"/>` + many(12, (i) => `<path d="M${50 + i * 84} ${1070 + (i % 3) * 34}a40 40 0 0 1 80 0z" fill="${[C.tom, C.saf, C.mag][i % 3]}"/><rect x="${88 + i * 84}" y="${1066 + (i % 3) * 34}" width="4" height="46" fill="${C.ink}"/>`) + `<path d="M1240 990h170l-28 44h-114z" fill="#fff"/><path d="M1320 982v-130l70 116z" fill="${C.tom}"/>`,
  lemons: () => sky("#1b8f8a", "#7fd0c4") + many(24, () => { const x = rnd() * 1600, y = rnd() * 1000; return `<path transform="rotate(${rnd() * 360} ${x} ${y})" d="M${x - 130} ${y}q130-110 260 0q-130 110-260 0z" fill="${rnd() > 0.5 ? "#00665c" : "#3f8a34"}"/>`; }) + many(9, (i) => { const x = 170 + (i % 5) * 320 + (i > 4 ? 150 : 0), y = 340 + (i > 4 ? 420 : 0) + rnd() * 90; return `<g transform="rotate(${rnd() * 50 - 25} ${x} ${y})"><path d="M${x - 130} ${y}q20-100 120-100q100 0 130 86l24 14-24 14q-30 86-130 86q-100 0-120-100z" fill="${C.saf}"/><path d="M${x - 80} ${y - 30}q40-46 90-44" stroke="#fff1d6" stroke-width="12" fill="none" stroke-linecap="round"/></g>`; }),
  terrace: () => sky("#a8124c", "#ffb35c") + sun(800, 640, 170) + `<rect y="700" width="1600" height="300" fill="#0b5f6a"/>` + many(9, (i) => `<rect x="${800 - 170 + i * 14 + rnd() * 30}" y="${724 + i * 28}" width="${300 - i * 24}" height="9" fill="${C.saf}"/>`) + `<path d="M0 1000h1600v200H0z" fill="${C.ink}"/>` + many(17, (i) => `<path d="M${i * 100 + 20} 1000q-24-60 0-100h30q24 40 0 100z" fill="#fff1d6"/>`) + `<rect y="880" width="1600" height="26" fill="#fff1d6"/>` + person(540, 1010, 1.7, C.tom) + person(690, 1010, 1.8, C.jade) + many(40, () => `<circle cx="${rnd() * 1600}" cy="${rnd() * 160}" r="${16 + rnd() * 28}" fill="${rnd() > 0.4 ? C.mag : C.rose}"/>`),
  sea: (k) => sky("#ffb35c", "#ffe3a8") + sun(1150, 330, 100, "#fff1d6") + `<path d="M0 420q180-90 330 40t260 180H0z" fill="#5c7d3a"/><rect y="600" width="1600" height="600" fill="${C.sea}"/>` + many(9, (i) => `<path d="M-400 ${650 + i * 62}${many(14, () => "q80-34 160 0")}" transform="translate(${Math.sin((k + i / 9) * Math.PI * 2) * 60 + 30} ${Math.sin((k + i / 5) * Math.PI * 2) * 8})" stroke="#c9f0ec" stroke-width="9" fill="none"/>`) + `<g transform="translate(${300 + k * 620} ${Math.sin(k * 12.57) * 12}) rotate(${Math.sin(k * 12.57) * 3} 200 780)"><path d="M60 780h360l-54 90H114z" fill="${C.tom}"/><path d="M240 768V470l150 270z" fill="#fff"/><path d="M224 768V530l-110 210z" fill="${C.saf}"/></g>`,
};
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1200" width="1600" height="1200">${body}</svg>`;

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
const shoot = async (html, path, size = { width: 1600, height: 1200 }, type = "png") => {
  await page.setViewportSize(size);
  await page.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${html}`);
  await page.screenshot({ path, type });
};
for (const [name, f] of Object.entries(scenes)) if (name !== "sea") await shoot(svg(f()), join(tmp, `${name}.png`));
for (let i = 0; i < 72; i++) await shoot(svg(scenes.sea(i / 72)), join(tmp, `f${String(i).padStart(3, "0")}.jpg`), { width: 960, height: 720 }, "jpeg");
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${C.tom}"/><circle cx="44" cy="20" r="10" fill="${C.saf}"/><path d="M8 54q10-22 24-14t24-14" fill="none" stroke="#fff1d6" stroke-width="5" stroke-linecap="round" stroke-dasharray="1 9"/><circle cx="9" cy="53" r="5" fill="#fff1d6"/><circle cx="56" cy="26" r="5" fill="#fff1d6"/></svg>`;
writeFileSync("public/icon.svg", icon);
await shoot(icon, "public/icon.png", { width: 180, height: 180 });
await browser.close();

// name, file type, local time, place (none for the photo that is left to be placed by hand)
const shots = [
  ["trastevere", "jpg", "2026:05:09 18:42:00", 41.8896, 12.4695], ["fountain", "jpg", "2026:05:09 20:55:00", 41.8893, 12.47],
  ["colosseum", "jpg", "2026:05:10 09:12:00", 41.8902, 12.4922], ["gelato", "png", "2026:05:10 11:30:00", 41.8911, 12.4931],
  ["naples", "heic", "2026:05:11 10:05:00", 40.8322, 14.2465], ["pizza", "jpg", "2026:05:11 13:20:00"],
  ["pompeii", "jpg", "2026:05:12 09:40:00", 40.7497, 14.4846], ["fresco", "webp", "2026:05:12 11:15:00", 40.7502, 14.4838],
  ["positano", "jpg", "2026:05:13 10:25:00", 40.6281, 14.485], ["lemons", "jpg", "2026:05:13 12:10:00", 40.6286, 14.4862], ["terrace", "heic", "2026:05:13 20:04:00", 40.6279, 14.4871],
];
writeFileSync(join(tmp, "shots.json"), JSON.stringify(shots));
writeFileSync(join(tmp, "save.py"), `
import json, sys, piexif, pillow_heif
from PIL import Image
pillow_heif.register_heif_opener()
tmp, out = sys.argv[1:]
def dms(x):
    x = abs(x); d = int(x); m = int((x - d) * 60)
    return ((d, 1), (m, 1), (round((x - d - m / 60) * 3600 * 1000), 1000))
for name, ext, when, *place in json.load(open(f"{tmp}/shots.json")):
    im = Image.open(f"{tmp}/{name}.png").convert("RGB")
    ex = {"0th": {piexif.ImageIFD.Make: b"Trailbook", piexif.ImageIFD.Model: b"Demo"}, "Exif": {piexif.ExifIFD.DateTimeOriginal: when.encode(), 0x9011: b"+02:00"}, "GPS": {}}
    if place:
        ex["GPS"] = {1: b"N", 2: dms(place[0]), 3: b"E", 4: dms(place[1])}
    raw = piexif.dump(ex)
    if ext == "png": im = im.quantize(96)
    im.save(f"{out}/{name}.{ext}", exif=raw, **({"optimize": True} if ext == "png" else {"quality": 80}))
`);
execFileSync(process.env.PYTHON ?? "python3", [join(tmp, "save.py"), tmp, out], { stdio: "inherit" });
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "24", "-i", join(tmp, "f%03d.jpg"), "-c:v", "libx264", "-crf", "27", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-metadata", "creation_time=2026-05-13T09:00:00Z", "-metadata", "location=+40.6270+014.4855/", "-metadata", "location-eng=+40.6270+014.4855/", `${out}/boat.mov`], { stdio: "inherit" });
writeFileSync(`${out}/files.json`, JSON.stringify([...shots.map(([n, e]) => `${n}.${e}`), "boat.mov"]));
