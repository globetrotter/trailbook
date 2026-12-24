import { type T, translator } from "./i18n";
import { distance } from "./stops";
import type { Highlight, Lang, OwnQuiz, Quiz } from "./types";

/** What the quiz may ask about a stop. */
export interface QuizSource {
  id: string;
  name: string;
  lat: number;
  lon: number;
  highlights: Highlight[];
  own?: OwnQuiz;
  /** How often the person asked for another question. */
  turn?: number;
}

const hash = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
/** Same order every time, so a question doesn't reshuffle while the page is in use. */
function mix(answer: string, wrong: string[], seed: string): Pick<Quiz, "options" | "answer"> {
  const options = [answer, ...wrong].map((o) => [hash(`${seed}|${o}`), o] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  return { options, answer: options.indexOf(answer) };
}
const same = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" }) === 0;
const unique = (a: string[]) => a.filter((x, i) => a.findIndex((y) => same(x, y)) === i);
const shortest = (text: string) => (text.length > 260 ? `${text.slice(0, 250).replace(/\s+\S*$/, "")} …` : text);

/** A sentence with its number taken out. */
function missingNumber(h: Highlight, t: T, seed: string): Quiz | undefined {
  const m = /(?<![\p{L}\d.,–-])\d{2,4}(?![\d%]|[.,]\d)/u.exec(h.text);
  if (!m || h.title.includes(m[0])) return undefined;
  const n = Number(m[0]);
  if (n < 10) return undefined;
  const year = n >= 1000 && n <= new Date().getFullYear();
  const step = year ? [13, 41, 68][hash(seed) % 3] : Math.max(3, Math.round(n * 0.2));
  const down = n - step;
  const up = n + step;
  const wrong = year && up > new Date().getFullYear() ? [down, n - 2 * step] : hash(`${seed}n`) % 2 ? [down, up] : [up, up + step];
  const gap = h.text.replace(new RegExp(`(?<!\\d)${m[0]}(?!\\d)`, "g"), "____");
  return { ask: t("quizNumber"), quote: shortest(gap), ...mix(m[0], wrong.map(String), seed), why: h.text };
}

/** A description whose subject has to be guessed. */
function whatIsIt(h: Highlight, others: string[], t: T, seed: string): Quiz | undefined {
  // Endings change with grammar (Róma, Rómában), so hide every word that starts like one in the title.
  const stems = (h.title.match(/[\p{L}\d]{4,}/gu) ?? []).map((w) => w.slice(0, Math.max(4, w.length - 2)).toLowerCase());
  const alike = (w: string) => stems.some((s) => w.toLowerCase().startsWith(s));
  // "Pompei" next to "Pompeii" would be a trap, not a question.
  const wrong = others.filter((o) => !(o.match(/[\p{L}\d]+/gu) ?? []).some(alike));
  if (wrong.length < 2 || h.text.length < 40) return undefined;
  const text = h.text.replace(/[\p{L}\d]+/gu, (w) => (alike(w) ? "____" : w)).replace(/____([\s'’-]+____)+/g, "____");
  if (!text.replace(/____/g, "").trim() || !stems.length) return undefined;
  const pick = [...wrong].sort((a, b) => hash(seed + a) - hash(seed + b)).slice(0, 2);
  return { ask: t("quizWhat"), quote: shortest(text), ...mix(h.title, pick, seed), why: h.text };
}

function howFar(s: QuizSource, prev: QuizSource, lang: Lang, t: T): Quiz | undefined {
  const km = distance(s, prev) / 1000;
  if (km < 0.5) return undefined;
  const round = (x: number) => {
    const p = 10 ** Math.max(-1, Math.floor(Math.log10(x)) - 1);
    return Math.round(x / p) * p;
  };
  const show = (x: number) => `${new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(round(x))} km`;
  // The right answer must not always be the biggest or the middle one.
  const [a, b] = [[0.4, 2.3], [0.2, 0.45], [2.1, 4]][hash(s.id) % 3].map((k) => show(km * k));
  const right = show(km);
  return { ask: t("quizFar", { place: prev.name }), ...mix(right, [a, b], s.id), why: t("quizFarWhy", { km: right }) };
}

/** Writes one question per stop from facts that are already in the story, so it works offline and in any place. */
export function makeQuiz(all: QuizSource[], i: number, lang: Lang): Quiz | undefined {
  const s = all[i];
  if (s.own === "off") return undefined;
  if (s.own) {
    const wrong = unique(s.own.wrong.map((w) => w.trim()).filter(Boolean)).filter((w) => !same(w, s.own && s.own !== "off" ? s.own.right.trim() : ""));
    return s.own.ask.trim() && s.own.right.trim() && wrong.length ? { ask: s.own.ask.trim(), ...mix(s.own.right.trim(), wrong, s.id) } : undefined;
  }
  const t = translator(lang);
  const usable = s.highlights.filter((h) => h.title.trim() && h.text.trim());
  const titles = unique(all.flatMap((x) => x.highlights.map((h) => h.title.trim())).filter(Boolean));
  const numbers = usable.map((h, k) => missingNumber(h, t, `${s.id}${k}`));
  const names = usable.map((h, k) => whatIsIt(h, titles, t, `${s.id}${k}`));
  const list = [...names.slice(0, 1), ...numbers, ...names.slice(1), i > 0 && howFar(s, all[i - 1], lang, t)].filter((q): q is Quiz => !!q && new Set(q.options).size === q.options.length);
  // Neighbouring stops start at different kinds of question.
  return list.length ? list[(i + (s.turn ?? 0)) % list.length] : undefined;
}
