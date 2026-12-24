# Trailbook

Import the photos of a trip and get a mapped story: stops in time order, place names, nearby highlights and your own notes. Export it as one HTML file that anyone can open.

Photos stay in the browser. Only the position of a stop, or a search you type, is sent out to look up places.

## Run it

You need [Node](https://nodejs.org) 20 or newer.

    npm install
    npm run build
    npm start          # http://localhost:4321

`npm start -- --lan` also lets phones on the same network open it. `npm run dev` reloads while you edit, `npm test` runs the tests and `npm run check` checks the types.

Settings are environment variables: `PORT`, `CONTACT` (an address or URL sent to the lookup services so they can reach you), `LOOKUPS=off` (stops all lookups), `NOMINATIM_URL` and `WIKIPEDIA_URL` (other servers; the second must contain `{lang}`).

## How it is built

- `src/` is the browser app. `story.ts` and `story.css` draw the story in the app and in the exported file, which is why both look the same.
- `src/media.worker.ts` reads and shrinks photos. HEIC uses the browser's own support where there is one, otherwise libheif.
- `server/api.ts` holds the three lookups: `/api/reverse`, `/api/search` and `/api/highlights`. `server/local.ts` serves them together with the app.
- `scripts/make-demo.mjs` draws the demo trip in `public/demo`.

## Before opening it to other people

- The public [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) server allows one request per second for the whole app, not per visitor. A busy site needs another geocoder.
- Albums live in one browser on one device. Clearing the browser's data deletes them, so export what you want to keep.

## Credits

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), tiles by [OpenFreeMap](https://openfreemap.org) and [OpenMapTiles](https://www.openmaptiles.org/). Highlights come from Wikipedia under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Uses Leaflet, MapLibre GL JS, exifr and [libheif](https://github.com/strukturag/libheif) through libheif-js (LGPL-3.0). Fonts: Yeseva One and Nunito Sans (OFL).
