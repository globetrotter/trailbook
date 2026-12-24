import type { Album, MediaSize } from "./types";

let opened: Promise<IDBDatabase> | undefined;
function open() {
  return (opened ??= new Promise((ok, fail) => {
    const r = indexedDB.open("trailbook", 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("albums", { keyPath: "id" });
      r.result.createObjectStore("media");
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  }));
}
async function run<T>(store: string, mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await open();
  return new Promise((ok, fail) => {
    const tx = db.transaction(store, mode);
    const req = work(tx.objectStore(store));
    tx.oncomplete = () => ok(req?.result as T);
    tx.onerror = tx.onabort = () => fail(tx.error);
  });
}

const key = (id: string, size: MediaSize) => `${id}/${size}`;
export const listAlbums = () => run<Album[]>("albums", "readonly", (s) => s.getAll()).then((a) => a.sort((x, y) => y.updated - x.updated));
export const saveAlbum = (a: Album) => run("albums", "readwrite", (s) => s.put(a));
export const getMedia = (id: string, size: MediaSize) => run<Blob | undefined>("media", "readonly", (s) => s.get(key(id, size)));
export const putMedia = (id: string, media: Partial<Record<MediaSize, Blob>>) =>
  run("media", "readwrite", (s) => {
    for (const [size, blob] of Object.entries(media)) if (blob) s.put(blob, key(id, size as MediaSize));
  });
export const dropMedia = (ids: string[]) =>
  run("media", "readwrite", (s) => {
    for (const id of ids) for (const size of ["s", "l", "v"] as const) s.delete(key(id, size));
  });
export async function deleteAlbum(a: Album) {
  await run("albums", "readwrite", (s) => s.delete(a.id));
  await dropMedia(a.photos.map((p) => p.id));
}
