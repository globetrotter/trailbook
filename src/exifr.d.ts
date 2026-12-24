declare module "exifr/dist/full.esm.mjs" {
  const exifr: { parse(data: Uint8Array | ArrayBuffer | Blob, options?: object): Promise<any> };
  export default exifr;
}
declare module "libheif-js/libheif-wasm/libheif-bundle.mjs" {
  interface HeifImage {
    get_width(): number;
    get_height(): number;
    is_primary(): boolean;
    display(into: { data: Uint8ClampedArray; width: number; height: number }, done: (r: unknown) => void): void;
    free(): void;
  }
  const factory: (options?: object) => { HeifDecoder: new () => { decode(b: Uint8Array): HeifImage[] }; ready?: Promise<unknown> };
  export default factory;
}
