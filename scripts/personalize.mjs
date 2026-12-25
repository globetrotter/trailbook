// Adds what only the site's owner knows to dist/web: its address and who runs it.
// Runs right before the upload, so the details are in neither the repository nor a stored build.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { FOOTER, imprintPage, privacyPage, readOperator } from "./legal.mjs";

const out = "dist/web";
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
