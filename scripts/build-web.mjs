// Puts together dist/web: the built app with the PHP lookups, ready for a PHP web space.
import { cpSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";

const out = "dist/web";
rmSync(out, { recursive: true, force: true });
cpSync("dist/app", out, { recursive: true });
// index.php sends this page with the right headers.
renameSync(`${out}/index.html`, `${out}/app.html`);
cpSync("web", out, { recursive: true });
const csp = JSON.parse(readFileSync("server/csp.json", "utf8")).join("; ");
writeFileSync(`${out}/index.php`, readFileSync("web/index.php", "utf8").replace("@CSP@", csp));
for (const f of ["LICENSE", "THIRD-PARTY-NOTICES.md"]) cpSync(f, `${out}/${f}`);
writeFileSync(`${out}/.trailbook`, "This folder is filled by Trailbook's deploy script.\n");
