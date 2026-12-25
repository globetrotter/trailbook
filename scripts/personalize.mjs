// Adds what only the site's owner knows to dist/web: its address and who runs it.
// Runs right before the upload, so the details are in neither the repository nor a stored build.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { LOCAL, PAGES } from "./help.mjs";
import { FOOTER, imprintPage, privacyPage, readOperator } from "./legal.mjs";

const out = "dist/web";
const change = (file, from, to) => {
  const text = readFileSync(file, "utf8");
  if (!text.includes(from)) throw new Error(`${file} no longer contains ${from}`);
  writeFileSync(file, text.replaceAll(from, () => to));
};
// The lookup services want to know which site is asking.
const site = process.env.SITE_URL ?? "";
if (/^https:\/\/[\w.-]+\/?$/.test(site)) change(`${out}/api/index.php`, 'const CONTACT = "";', `const CONTACT = "${site}";`);

// The start page, the how-to pages and llms.txt name their own address.
const help = Object.values(PAGES).map((f) => `${out}/${f}`);
if (/^https:\/\/[\w.-]+\/?$/.test(site)) for (const f of [`${out}/app.html`, `${out}/llms.txt`, ...help]) change(f, LOCAL, site.replace(/\/$/, ""));
// Only a public site asks to be found. The legal pages stay out of search engines.
if (process.env.SITE_PUBLIC === "true") {
  change(`${out}/app.html`, '<meta name="robots" content="noindex" />', "");
  for (const f of help) change(f, '<meta name="robots" content="noindex">\n', "");
  const home = site.replace(/\/$/, "");
  writeFileSync(`${out}/robots.txt`, `User-agent: *\nDisallow: /api/\n\nSitemap: ${home}/sitemap.xml\n`);
  writeFileSync(`${out}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${["", ...Object.values(PAGES)].map((p) => `<url><loc>${home}/${p}</loc></url>`).join("\n")}\n</urlset>\n`);
}

// The operator's details come from outside, so they never end up in the repository.
if (process.env.OPERATOR?.trim()) {
  const operator = readOperator(process.env.OPERATOR);
  const font = (start) => `/assets/${readdirSync(`${out}/assets`).find((f) => f.startsWith(start) && f.endsWith(".woff2"))}`;
  const fonts = { title: font("yeseva-one-latin-400"), text: font("nunito-sans-latin-wght") };
  writeFileSync(`${out}/impressum.html`, imprintPage(operator, fonts));
  writeFileSync(`${out}/datenschutz.html`, privacyPage(operator, fonts));
  for (const f of [`${out}/app.html`, ...help]) change(f, "</body>", `${FOOTER}</body>`);
} else console.log("OPERATOR is not set, so there is no legal notice and no privacy policy.");
