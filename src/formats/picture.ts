import { plural, translator } from "../i18n";
import { madeWith } from "../share";
import type { Story } from "../types";
import { TEXT, TITLE, drawCredit, drawPhoto, drawPin, drawRoute, fitText, loadFonts, openPhoto } from "./draw";
import { SAFFRON, TOMATO, spread } from "./look";
import { LAND, Painter, frame, line, on } from "./still";

// One upright picture in the 4:5 shape that social networks show whole.
const W = 1080;
const H = 1350;
const GAP = 8;

export async function makePicture(story: Story, progress: (n: number, total: number) => void): Promise<Blob> {
  const t = translator(story.lang);
  const photos = story.stops.flatMap((s) => s.photos);
  const facts = [story.dates, plural(t, "stops1", "stopsN", story.stops.length), plural(t, "photos1", "photosN", photos.length)].filter(Boolean).join(" · ");
  await loadFonts(story.title + facts);
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;

  const stills = photos.filter((p) => p.kind === "image");
  const picks = spread(stills.length ? stills : photos, 3);
  const top = 560;
  const side = 380;
  const boxes =
    picks.length === 3
      ? [{ x: 0, y: 0, w: W - side - GAP, h: top }, { x: W - side, y: 0, w: side, h: (top - GAP) / 2 }, { x: W - side, y: (top + GAP) / 2, w: side, h: (top - GAP) / 2 }]
      : picks.map((_, i) => ({ x: (i * (W + GAP)) / picks.length, y: 0, w: (W - GAP * (picks.length - 1)) / picks.length, h: top }));
  g.fillStyle = TOMATO;
  g.fillRect(0, 0, W, H);
  for (const [i, p] of picks.entries()) {
    const img = await openPhoto(p);
    drawPhoto(g, img, boxes[i]);
    img.close();
    progress(i + 1, picks.length + 1);
  }

  const title = fitText(g, story.title, (s) => `${s}px ${TITLE}`, 92, 44, W - 112, 2);
  const small = fitText(g, facts, (s) => `800 ${s}px ${TEXT}`, 32, 22, W - 112, 1);
  const band = title.lines.length * title.size * 1.1 + small.size + 92;
  g.fillStyle = "#fff";
  g.font = `${title.size}px ${TITLE}`;
  let y = top + 36 + title.size * 0.9;
  for (const l of title.lines) {
    g.fillText(l, 56, y);
    y += title.size * 1.1;
  }
  g.font = `800 ${small.size}px ${TEXT}`;
  g.fillText(small.lines[0], 56, top + band - 36);

  const from = top + band;
  const pts = line(story.stops);
  // Painted at half size and twice the sharpness, so the names on the map are big enough to read.
  const view = frame(pts, W / 2, (H - from) / 2, { top: 34, right: 40, bottom: 48, left: 40 }, 14);
  const painter = new Painter(story.lang);
  const map = await painter.paint(view, 2).finally(() => painter.close());
  g.save();
  g.translate(0, from);
  g.beginPath();
  g.rect(0, 0, W, H - from);
  g.clip();
  g.fillStyle = LAND;
  g.fillRect(0, 0, W, H - from);
  if (map) g.drawImage(map, 0, 0, W, H - from);
  const path = pts.map((p) => on(view, p)).map((p) => ({ x: p.x * 2, y: p.y * 2 }));
  drawRoute(g, path, 2);
  const r = path.length > 40 ? 15 : path.length > 20 ? 20 : 27;
  for (let i = path.length - 1; i >= 0; i--) drawPin(g, path[i], i, r);
  g.restore();
  if (map) drawCredit(g, W, H, 17, "right");
  // Smaller with a long address, so the map's credit on the right stays readable.
  const label = fitText(g, madeWith(t), (s) => `800 ${s}px ${TEXT}`, 24, 14, W - 530, 1);
  const made = label.lines[0];
  g.font = `800 ${label.size}px ${TEXT}`;
  g.fillStyle = SAFFRON;
  g.fillRect(0, H - 48, g.measureText(made).width + 40, 48);
  g.fillStyle = "#2f0d36";
  g.fillText(made, 20, H - 16);
  return new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error("picture"))), "image/jpeg", 0.92));
}
