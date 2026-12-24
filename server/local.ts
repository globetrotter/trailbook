// Runs Trailbook on this computer: serves the built app and answers its lookups.
//   node trailbook.mjs            only this computer can open it
//   node trailbook.mjs --lan      phones on the same network can open it too
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { handleApi } from "./api";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "app");
const port = Number(process.env.PORT) || 4321;
const lan = process.argv.includes("--lan");
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".heic": "image/heic", ".mp4": "video/mp4", ".mov": "video/quicktime", ".woff2": "font/woff2", ".woff": "font/woff", ".wasm": "application/wasm",
};
const CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self' data:; worker-src 'self' blob:; connect-src 'self' blob: data: https://tiles.openfreemap.org; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

const answers = new Map<string, string>();

createServer(async (req, res) => {
  const send = (status: number, type: string, body: string | Uint8Array) => {
    res.writeHead(status, { "content-type": type, "content-security-policy": CSP, "cache-control": "no-cache", "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin" });
    res.end(body);
  };
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname.startsWith("/api/")) {
      const site = req.headers["sec-fetch-site"];
      if (site && site !== "same-origin" && site !== "none") return send(403, "text/plain", "Forbidden");
      const key = url.pathname + url.search;
      const known = answers.get(key);
      if (known) return send(200, TYPES[".json"], known);
      const reply = await handleApi(new Request(url, { method: req.method }), process.env);
      const body = await reply.text();
      if (reply.ok) {
        if (answers.size > 5000) answers.clear();
        answers.set(key, body);
      }
      return send(reply.status, TYPES[".json"], body);
    }
    const file = normalize(join(root, decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname)));
    if (!file.startsWith(root + sep)) return send(404, "text/plain", "Not found");
    send(200, TYPES[extname(file)] ?? "application/octet-stream", await readFile(file));
  } catch {
    send(404, "text/plain", "Not found");
  }
}).listen(port, lan ? "0.0.0.0" : "127.0.0.1", () => {
  console.log(`Trailbook is running. Open http://localhost:${port}`);
  if (lan)
    for (const n of Object.values(networkInterfaces()).flat())
      if (n?.family === "IPv4" && !n.internal) console.log(`On your phone: http://${n.address}:${port}`);
  console.log("Press Ctrl+C to stop.");
});
