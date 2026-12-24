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
/** Safari's private windows refuse to store Blobs, so there the bytes are stored instead. */
interface Bytes { bytes: ArrayBuffer; type: string }
export const getMedia = (id: string, size: MediaSize) =>
  run<Blob | Bytes | undefined>("media", "readonly", (s) => s.get(key(id, size))).then((m) => (m && "bytes" in m && m.bytes instanceof ArrayBuffer ? new Blob([m.bytes], { type: m.type }) : (m as Blob | undefined)));

let blobs = true;
export async function putMedia(id: string, media: Partial<Record<MediaSize, Blob>>) {
  const list = Object.entries(media).filter((e): e is [MediaSize, Blob] => !!e[1]);
  const put = (items: [MediaSize, Blob | Bytes][]) =>
    run("media", "readwrite", (s) => {
      for (const [size, x] of items) s.put(x, key(id, size));
    });
  if (blobs)
    try {
      return await put(list);
    } catch (e) {
      if ((e as Error)?.name === "QuotaExceededError") throw e;
    }
  await put(await Promise.all(list.map(async ([size, b]): Promise<[MediaSize, Bytes]> => [size, { bytes: await b.arrayBuffer(), type: b.type }])));
  blobs = false;
}
export const dropMedia = (ids: string[]) =>
  run("media", "readwrite", (s) => {
    for (const id of ids) for (const size of ["s", "l", "v"] as const) s.delete(key(id, size));
  });
export async function deleteAlbum(a: Album) {
  await run("albums", "readwrite", (s) => s.delete(a.id));
  await dropMedia(a.photos.map((p) => p.id));
}
