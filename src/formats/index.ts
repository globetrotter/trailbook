import type { Key } from "../i18n";
import type { Album, Story } from "../types";

/** Everything an album can be saved as besides the HTML page. The id is also the file's ending. */
export type Format = "pdf" | "mp4" | "jpg" | "trailbook" | "gpx" | "kml";
export const FORMATS: { id: Format; name: Key; hint: Key }[] = [
  { id: "pdf", name: "fPdf", hint: "fPdfHint" },
  { id: "mp4", name: "fMp4", hint: "fMp4Hint" },
  { id: "jpg", name: "fJpg", hint: "fJpgHint" },
  { id: "trailbook", name: "fTrailbook", hint: "fTrailbookHint" },
  { id: "gpx", name: "fGpx", hint: "fGpxHint" },
  { id: "kml", name: "fKml", hint: "fKmlHint" },
];

type Progress = (n: number, total: number) => void;
/** `common` is false for a video in a format that not every app accepts. The code for each format loads when it is first used. */
export async function makeFormat(format: Format, album: Album, story: Story, progress: Progress, signal: AbortSignal): Promise<{ blob: Blob; common: boolean }> {
  switch (format) {
    case "pdf":
      return { blob: await (await import("./book")).makeBook(story, progress, signal), common: true };
    case "mp4":
      return (await import("./film")).makeFilm(story, progress, signal);
    case "jpg":
      return { blob: await (await import("./picture")).makePicture(story, progress), common: true };
    case "trailbook":
      return { blob: await (await import("./keep")).packAlbum(album, progress, signal), common: true };
    case "gpx":
      return { blob: (await import("./route")).gpx(story), common: true };
    case "kml":
      return { blob: (await import("./route")).kml(story), common: true };
  }
}
