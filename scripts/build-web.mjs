// Puts together dist/web: the built app with the PHP lookups, ready for a PHP web space.
import { cpSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";

const out = "dist/web";
rmSync(out, { recursive: true, force: true });
cpSync("dist/app", out, { recursive: true });
// index.php sends this page with the right headers.
renameSync(`${out}/index.html`, `${out}/app.html`);
cpSync("web", out, { recursive: true });
const rules = JSON.parse(readFileSync("server/csp.json", "utf8"));
const csp = rules.join("; ");
// The page can also be opened directly, without index.php's headers. A page can't set frame-ancestors for itself.
const own = rules.filter((r) => !r.startsWith("frame-ancestors")).join("; ");
const page = readFileSync(`${out}/app.html`, "utf8");
// The second line lets the app send its anonymous counts, which only this PHP copy can add up.
const secured = page.replace('<meta charset="utf-8" />', `$&\n    <meta http-equiv="Content-Security-Policy" content="${own}" />\n    <meta name="trailbook-counts" content="on" />`);
if (secured === page) throw new Error("no place for the Content-Security-Policy in index.html");
writeFileSync(`${out}/app.html`, secured);
writeFileSync(`${out}/index.php`, readFileSync("web/index.php", "utf8").replace("@CSP@", csp));
for (const f of ["LICENSE", "THIRD-PARTY-NOTICES.md"]) cpSync(f, `${out}/${f}`);
writeFileSync(`${out}/.trailbook`, "This folder is filled by Trailbook's deploy script.\n");
