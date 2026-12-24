/** Random id. crypto.randomUUID is missing when a phone opens the app over plain http on the home network. */
export const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
