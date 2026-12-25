import type { Album } from "./types";

// Anonymous totals for whoever runs a public copy: how many albums are started and exported.
// Which albums were already counted is only remembered until the page is closed. Nothing is stored
// on the device for this, and nothing about an album is sent.
const created = new Set<string>();
const exported = new Set<string>();

/** Only the build for a web space asks for counts, so copies on people's own computers send none. */
export const counting = !!document.querySelector('meta[name="trailbook-counts"]');

function send(params: Record<string, string>) {
  if (!counting) return;
  void fetch("/api/count", { method: "POST", body: new URLSearchParams(params), keepalive: true }).catch(() => {});
}

// An AI agent gives itself away by using window.trailbook or the WebMCP tools. One that only clicks looks like a person.
let agent = false;
const by = () => (agent ? "agent" : "person");

// Agents put the photos in first and call the tools only after that, so a new album waits a moment to be counted.
let held = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
function settle() {
  clearTimeout(timer);
  for (; held > 0; held--) send({ event: "created", by: by() });
}
addEventListener("pagehide", settle);
document.addEventListener("visibilitychange", () => document.hidden && settle());

export function agentHere() {
  agent = true;
  settle();
}
/** A new album got its first photos. */
export function countCreated(a: Album) {
  if (a.demo || created.has(a.id)) return;
  created.add(a.id);
  held++;
  clearTimeout(timer);
  timer = setTimeout(settle, 60_000);
}
/** `album` says if this is the first export of an album made in this visit ("new") or before it ("earlier"), or a repeat. */
export function countExport(a: Album, format: string) {
  if (a.demo) return;
  settle();
  const album = exported.has(a.id) ? "again" : created.has(a.id) ? "new" : "earlier";
  exported.add(a.id);
  send({ event: "export", format, album, by: by() });
}
