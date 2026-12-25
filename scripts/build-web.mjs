// Puts together dist/web: the built app with the PHP lookups, ready for a PHP web space.
import { cpSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { FOOTER, imprintPage, privacyPage, readOperator } from "./legal.mjs";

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

const change = (file, from, to) => {
  const text = readFileSync(file, "utf8");
  if (!text.includes(from)) throw new Error(`${file} no longer contains ${from}`);
  writeFileSync(file, text.replace(from, () => to));
};
// The lookup services want to know which site is asking.
const site = process.env.SITE_URL ?? "";
if (/^https:\/\/[\w.-]+\/?$/.test(site)) change(`${out}/api/index.php`, 'const CONTACT = "";', `const CONTACT = "${site}";`);

// The operator's details come from outside, so they never end up in the repository.
if (process.env.OPERATOR?.trim()) {
  const operator = readOperator(process.env.OPERATOR);
  const font = (start) => `/assets/${readdirSync(`${out}/assets`).find((f) => f.startsWith(start) && f.endsWith(".woff2"))}`;
  const fonts = { title: font("yeseva-one-latin-400"), text: font("nunito-sans-latin-wght") };
  writeFileSync(`${out}/impressum.html`, imprintPage(operator, fonts));
  writeFileSync(`${out}/datenschutz.html`, privacyPage(operator, fonts));
  change(`${out}/app.html`, "</body>", `${FOOTER}</body>`);
} else console.log("OPERATOR is not set, so there is no legal notice and no privacy policy.");
