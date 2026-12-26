// Makes the finished albums that the start page shows, public/example/<language>.html, from the demo trip.
// Run it after changing the demo trip, the texts below or the exported page: npm run build && npm run example-files
// They are real exported albums, except that the viewer is linked instead of included. So it is always the current one.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const PORT = "4399";
/** Title, then the notes from stop to stop. */
const TEXTS = {
  en: ["From Rome to the Amalfi Coast", [
    "Our first evening. We only wanted a quick look around and stayed until the lights came on at the fountain.",
    "Up early to be there before the queues. The ice cream afterwards was the real highlight.",
    "One day, one pizza, no regrets. Vesuvius was in view the whole time.",
    "Bring a hat and water: there is hardly any shade. The colours on the walls are almost two thousand years old.",
    "By boat along the coast, lemons everywhere, and a last dinner on the terrace. We didn't want to go home.",
  ]],
  de: ["Von Rom an die Amalfiküste", [
    "Unser erster Abend. Wir wollten uns nur kurz umsehen und blieben, bis am Brunnen die Lichter angingen.",
    "Früh aufgestanden, um vor den Warteschlangen da zu sein. Das Eis danach war der eigentliche Höhepunkt.",
    "Ein Tag, eine Pizza, keine Reue. Den Vesuv hatten wir die ganze Zeit im Blick.",
    "Nehmt Hut und Wasser mit, es gibt kaum Schatten. Die Farben an den Wänden sind fast zweitausend Jahre alt.",
    "Mit dem Boot die Küste entlang, überall Zitronen und ein letztes Abendessen auf der Terrasse. Wir wollten nicht nach Hause.",
  ]],
  hu: ["Rómától az Amalfi-partig", [
    "Az első esténk. Csak egy rövid sétát terveztünk, de maradtunk, amíg ki nem gyúltak a fények a szökőkútnál.",
    "Korán keltünk, hogy megelőzzük a sorokat. Az igazi fénypont mégis az utána következő fagylalt volt.",
    "Egy nap, egy pizza, semmi megbánás. A Vezúvot végig láttuk.",
    "Hozzatok kalapot és vizet, mert alig van árnyék. A falak színei majdnem kétezer évesek.",
    "Hajóval a part mentén, mindenütt citromok, és egy utolsó vacsora a teraszon. Nem akartunk hazamenni.",
  ]],
};

const app = spawn(process.execPath, ["dist/trailbook.mjs"], { env: { ...process.env, PORT, LOOKUPS: "off" }, stdio: ["ignore", "pipe", "inherit"] });
let browser;
try {
  await new Promise((ok, fail) => {
    app.stdout.once("data", ok);
    app.once("exit", () => fail(new Error("Trailbook could not start. Run npm run build first.")));
  });
  browser = await chromium.launch({ executablePath: process.env.CHROME, channel: process.env.CHROME ? undefined : "chrome", args: ["--enable-unsafe-swiftshader"] });
  mkdirSync("public/example", { recursive: true });
  for (const [lang, [title, notes]] of Object.entries(TEXTS)) {
    const page = await (await browser.newContext({ acceptDownloads: true })).newPage();
    await page.addInitScript((l) => localStorage.setItem("lang", l), lang);
    await page.goto(`http://127.0.0.1:${PORT}/`);
    const ask = (name, input) => page.evaluate(([n, i]) => window.trailbook[n](i), [name, input]);
    const settled = async () => {
      for (;;) {
        const s = await ask("status");
        if (s.page === "album" && !s.busy && s.stops.length) return s;
        await new Promise((r) => setTimeout(r, 300));
      }
    };
    await page.locator("button.demo").click();
    let now = await settled();
    // The demo leaves the pizza without a place, to show how that works. It was eaten in Naples.
    const naples = await ask("status", { stop: 3 });
    await ask("place", { files: ["pizza.jpg"], lat: naples.lat, lon: naples.lon });
    await ask("edit", { title });
    now = await settled();
    if (now.stops.length !== notes.length || now.withoutPlace.length) throw new Error("The demo trip has changed. Adapt the notes.");
    for (const [i, note] of notes.entries()) await ask("edit", { stop: now.stops[i].stop, note });
    await settled();
    const download = page.waitForEvent("download");
    await ask("save", { format: "html", quality: "small", clips: true });
    let html = readFileSync(await (await download).path(), "utf8");
    const swap = (from, to, by) => {
      const a = html.indexOf(from);
      const b = html.indexOf(to, a);
      if (a < 0 || b < 0) throw new Error(`The exported page no longer contains ${from}`);
      html = html.slice(0, a) + by + html.slice(b + to.length);
    };
    swap("<script>document.", "</script>", '<meta name="robots" content="noindex">\n<link rel="icon" href="/icon.svg" type="image/svg+xml">\n<script src="/example/start.js"></script>');
    swap("<style>", "</style>", '<link rel="stylesheet" href="/export/viewer.css">');
    swap("<script>", "</script>", '<script src="/export/viewer.js"></script>');
    writeFileSync(`public/example/${lang}.html`, html);
    console.log(lang, html.length, now.stops.map((s) => s.name).join(", "));
    await page.context().close();
  }
} finally {
  await browser?.close();
  app.kill();
}
