import type { Story } from "../types";

// The stops and the line between them, for maps and sports watches. Only what an exported page shows as well:
// the places of the stops, not of every photo.

const xml = (s: string) =>
  // XML allows no control characters, not even escaped.
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/\p{Surrogate}/gu, "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const at = (n: number) => n.toFixed(6);
const about = (s: Story["stops"][number]) => [[s.country, s.dates].filter(Boolean).join(" · "), s.note.trim()].filter(Boolean).join("\n\n");

export function gpx(story: Story) {
  const stops = story.stops.map((s) => ({ pos: `lat="${at(s.lat)}" lon="${at(s.lon)}"`, name: xml(s.name), about: xml(about(s)) }));
  return new Blob([`<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Trailbook" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>${xml(story.title)}</name></metadata>
${stops.map((s) => `<wpt ${s.pos}><name>${s.name}</name><desc>${s.about}</desc></wpt>`).join("\n")}
<rte><name>${xml(story.title)}</name>
${stops.map((s) => `<rtept ${s.pos}><name>${s.name}</name></rtept>`).join("\n")}
</rte>
</gpx>
`], { type: "application/gpx+xml" });
}

export function kml(story: Story) {
  return new Blob([`<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document><name>${xml(story.title)}</name>
<Style id="route"><LineStyle><color>ff4f13b3</color><width>4</width></LineStyle></Style>
${story.stops.map((s, i) => `<Placemark><name>${i + 1}. ${xml(s.name)}</name><description>${xml(about(s))}</description><Point><coordinates>${at(s.lon)},${at(s.lat)}</coordinates></Point></Placemark>`).join("\n")}
${story.stops.length > 1 ? `<Placemark><name>${xml(story.title)}</name><styleUrl>#route</styleUrl><LineString><tessellate>1</tessellate><coordinates>${story.stops.map((s) => `${at(s.lon)},${at(s.lat)}`).join(" ")}</coordinates></LineString></Placemark>` : ""}
</Document>
</kml>
`], { type: "application/vnd.google-earth.kml+xml" });
}
