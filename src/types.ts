export type Lang = "en" | "de" | "hu";
export const LANGS: Lang[] = ["en", "de", "hu"];

export interface Highlight { title: string; text: string; url: string }

/** What a file says about when and where it was taken. */
export interface Meta {
  /** Clock time at the place, stored as if it were UTC. */
  t?: number;
  /** Offset from UTC in minutes, when the file has it. */
  off?: number;
  /** Real instant, for files that only record UTC. */
  utc?: number;
  lat?: number;
  lon?: number;
}
export interface Photo extends Meta {
  id: string;
  kind: "image" | "video";
  name: string;
  size: number;
  w: number;
  h: number;
  /** The file had no capture time, so its modified date is used. */
  guessed?: boolean;
  manual?: boolean;
  /** Bytes of the stored clip; absent when only a poster was kept. */
  clip?: number;
}
/** Missing `highlights` means Wikipedia has not answered yet; an empty list means it knows nothing nearby. */
export interface Look { name: string; country: string; highlights?: Highlight[]; lat: number; lon: number }
export interface Stop {
  id: string;
  photoIds: string[];
  lat: number;
  lon: number;
  from: number;
  to: number;
  /** The person's own name for the stop. It wins over looked-up names in every language. */
  name?: string;
  note: string;
  look: Partial<Record<Lang, Look>>;
  /** Highlights the person has edited, kept per language. */
  edited: Partial<Record<Lang, Highlight[]>>;
  quiz?: OwnQuiz;
  quizTurn?: number;
}
/** A question the person wrote, or "off" when they don't want one at this stop. */
export type OwnQuiz = "off" | { ask: string; right: string; wrong: string[] };
export interface Quiz { ask: string; quote?: string; options: string[]; answer: number; why?: string }
export interface Album {
  id: string;
  title: string;
  lang: Lang;
  /** Stop size in metres; 0 lets the app choose. */
  radius: number;
  photos: Photo[];
  stops: Stop[];
  updated: number;
  demo?: boolean;
}

/** Everything the story page shows. The app and the exported file draw from the same shape. */
export interface StoryStop {
  id: string;
  name: string;
  country: string;
  dates: string;
  note: string;
  lat: number;
  lon: number;
  highlights: Highlight[];
  pending?: boolean;
  failed?: boolean;
  quiz?: Quiz;
  /** Only in the app, for the quiz editor. */
  own?: OwnQuiz;
  photos: StoryPhoto[];
}
export interface StoryPhoto { id: string; kind: "image" | "video"; w: number; h: number; when: string; clip?: boolean }
export interface Story { title: string; lang: Lang; dates: string; stops: StoryStop[] }
export type MediaSize = "s" | "l" | "v";
