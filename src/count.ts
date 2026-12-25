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

/** A new album got its first photos. */
export function countCreated(a: Album) {
  if (a.demo || created.has(a.id)) return;
  created.add(a.id);
  send({ event: "created" });
}
/** `album` says if this is the first export of an album made in this visit ("new") or before it ("earlier"), or a repeat. */
export function countExport(a: Album, format: string) {
  if (a.demo) return;
  const album = exported.has(a.id) ? "again" : created.has(a.id) ? "new" : "earlier";
  exported.add(a.id);
  send({ event: "export", format, album });
}
