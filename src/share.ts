import type { T } from "./i18n";
import { h } from "./story";

const HOME = "https://trailbook.tothgati.de/";

/** Where people find Trailbook. The upload puts the site's address into index.html; a copy on someone's own computer, such as one an AI agent runs, points to the public site. */
export function siteAddress(): string {
  const url = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? "";
  return /^https:\/\//.test(url) ? url : HOME;
}
/** The address as people write it. */
export const shortAddress = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");
/** The line on pictures, videos and books, which can't have a button. */
export const madeWith = (t: T) => `${t("made")} · ${shortAddress(siteAddress())}`;

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Pages without https, such as an album served at home, have no clipboard. The old way still works there.
    const box = h("textarea", { readonly: true, style: "position:fixed;top:0;opacity:0" });
    box.value = text;
    document.body.append(box);
    box.select();
    const done = document.execCommand("copy");
    box.remove();
    return done;
  }
}

/** Opens the device's share menu, or copies the link where there is none. */
export function shareLink(t: T, label: string, what: { title: string; text?: string; url: string }) {
  const said = h("span", { class: "share-said", role: "status" });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const button = h("button", { type: "button", class: "share", onclick: async () => {
    if (navigator.share)
      try {
        return await navigator.share(what);
      } catch (e) {
        // Closing the menu is an answer too. Anything else means that it didn't open.
        if ((e as Error).name === "AbortError") return;
      }
    const done = await copy(what.url);
    clearTimeout(timer);
    said.textContent = done ? t("linkCopied") : what.url;
    if (done) timer = setTimeout(() => (said.textContent = ""), 4000);
  } }, label);
  return h("span", { class: "sharing" }, button, said);
}
