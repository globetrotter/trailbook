export interface HelpFonts { title: string; titleExt: string; text: string; textExt: string }
export interface HelpText { title: string; description: string; steps: [string, string][]; uses: [string, string][]; faq: [string, string][]; [key: string]: unknown }
export const LOCAL: string;
export const PAGES: Record<"en" | "de" | "hu", string>;
export const texts: Record<"en" | "de" | "hu", HelpText>;
export function helpPage(lang: "en" | "de" | "hu", fonts: HelpFonts): string;
export const llms: string;
export function helpPlugin(): import("vite").Plugin;
