# Contributing

1. Install [Node](https://nodejs.org) 22.12 or newer and run `npm install`.
2. `npm run dev` starts the app and reloads while you edit.
3. Before you open a pull request, run `npm run check`, `npm test` and `npm run build`. GitHub runs the same three.

A few things to keep in mind:

- Every text a person sees exists in English, German and Hungarian in `src/i18n.ts`. A test fails if one is missing.
- The how-to pages, the FAQ and `llms.txt` (for AI agents) come from `scripts/help.mjs`. When the app changes, check that they are still true.
- The app and the exported file share `src/story.ts` and `src/story.css`. Check a change in both.
- Albums saved with an older version must still open. New fields in `src/types.ts` have to be optional.
- Never add real photos to the repository or to an issue. They carry the place and time they were taken. The demo pictures are drawn by `scripts/make-demo.mjs`.
- The lookups must follow the [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) usage policy: one request per second, no search while typing.
