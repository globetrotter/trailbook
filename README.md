# Trailbook

Turn the photos of a trip into a story on a map, and share it as one HTML file that anyone can open.

**Trailbook is live at [trailbook.tothgati.de](https://trailbook.tothgati.de).** Make and export your own album in the browser, with nothing to install.

![An exported album: the cover with title and photos](docs/cover.jpg)

![A stop in the story, with its photos and the route on the map beside it](docs/stop.jpg)

*The pictures show the demo trip that comes with the app.*

## What it does

- Reads JPEG, PNG, WebP and HEIC/HEIF photos and short MP4, WebM and MOV clips. HEIC converts in the browser.
- Places photos by the location and time they carry. Photos without a location can be placed by tapping the map or searching.
- Groups them into stops in time order and draws the route on an OpenStreetMap map.
- Looks up place names and Wikipedia highlights in English, German or Hungarian.
- Asks a quiz question at every stop, written from the facts in the story. You can write your own instead.
- Lets you edit the title, stop names, notes and highlights.
- Exports the whole story as one HTML file with photos, clips and quiz inside. Without internet it still shows a picture of the map.
- Has a share button for the site. Exported albums link back to it, and an album on a website gets its own share button.
- Makes a PDF photo book, a short upright video, a picture to share, and GPX and KML routes, all in the browser.
- Saves an album as a Trailbook file, which can be opened and edited again on any device.

**Your photos stay in your browser.** Only the position of a stop, or a search you type, is sent out to look up places. An exported file does contain your photos and the positions of your stops, so share it with that in mind. A Trailbook file even holds the exact place of every photo.

## Run it yourself

You need [Node](https://nodejs.org) 22.12 or newer.

    git clone https://github.com/globetrotter/trailbook.git
    cd trailbook
    npm install
    npm run build
    npm start          # http://localhost:4321

`npm start -- --lan` also lets phones on the same network open it.

`npm run dev` reloads while you edit, `npm test` runs the tests and `npm run check` checks the types.

Settings are environment variables: `PORT`, `CONTACT` (an address or URL sent to the lookup services so they can reach you), `LOOKUPS=off` (stops all lookups), `NOMINATIM_URL` and `WIKIPEDIA_URL` (other servers; the second must contain `{lang}`).

## Let an AI agent make the album

An agent that can run commands on your computer can turn a folder of photos into a finished album. With Trailbook running, tell it, for example: "Read http://localhost:4321/llms.txt and make a Trailbook album from ~/Pictures/Rome." By hand, after the steps above:

    node scripts/album.mjs ~/Pictures/Rome                    # shows the stops, and photos without a place
    node scripts/album.mjs ~/Pictures/Rome --out rome.html    # writes the album

The ending of the `--out` file chooses the format, such as `.pdf`, `.mp4` or `.trailbook`.

A run that writes an album reports it to the live site's anonymous count: only that the script made one, and in which formats. `--no-count` or the environment variable `TRAILBOOK_COUNT=off` switches that off, and `TRAILBOOK_COUNT` can name the `/api/count` address of your own copy instead.

`--help` lists the options, such as a file with your title, places and notes. The command runs the app in a hidden Chrome, Edge or Chromium on your computer, so the photos stay there.

The running app also serves these instructions at `/llms.txt`, offers the same steps to browser agents as `window.trailbook`, and registers them as [WebMCP](https://developer.chrome.com/docs/ai/webmcp) tools in browsers that support it.

## Put it on a web space

Trailbook runs on any web hosting with PHP 8.1 or newer and Apache. Pick a PHP version that [still gets security fixes](https://www.php.net/supported-versions.php). `npm run build:web` puts everything to upload into `dist/web`.

GitHub can do the upload after every change to `main`, over encrypted FTP. It needs four [Actions secrets](https://docs.github.com/actions/security-guides/using-secrets-in-github-actions):

| Secret | Value |
| --- | --- |
| `FTP_SERVER` | The hosting's FTP server name |
| `FTP_USERNAME` | An FTP user that can only reach the site's own, empty folder |
| `FTP_PASSWORD` | That user's password |
| `SITE_URL` | The address of the site, starting with `https://` |

Without them, the upload is skipped. An optional fifth secret, `OPERATOR`, says who runs the site: the name on the first line, then the postal address, then an email address and, if you like, a phone number, each on its own line. With it, the site gets a legal notice and a privacy policy, linked at the bottom of every page. The texts in `scripts/legal.mjs` describe this app on All-Inkl hosting in Germany, with access logs that shorten IP addresses and are kept for 7 days, and with access statistics made from them, so check that they fit your copy. If you upload by hand, run `node scripts/personalize.mjs` after the build, with `OPERATOR` and `SITE_URL` set.

 The upload also stops if the site doesn't ask for a password, so a private copy can't go public by accident. To run a public copy, set the Actions variable `SITE_PUBLIC` to `true`. That needs the legal pages. A public copy also asks search engines and AI agents to find it: it gets a `robots.txt` and a sitemap, and only its legal pages stay out of search results.

On the web space, an optional `api/config.php` can hold the lookup settings, for example `<?php return ["CONTACT" => "https://example.org"];`. Uploads leave it alone.

### How many albums are made

A copy on a web space adds up anonymous monthly totals: albums created, and files exported by format, separately for people and AI agents. An agent is recognised when it uses `window.trailbook` or the WebMCP tools; one that only clicks counts as a person. The page `/numbers/` shows them. It has no password of its own, so protect that folder in your hosting's settings if the totals are only for you. They are kept in `api/counts`, which uploads leave alone. A copy on your own computer counts nothing, except for `scripts/album.mjs` as described above.

## How it is built

- `src/` is the browser app. `story.ts` and `story.css` draw the story in the app and in the exported file, which is why both look the same.
- `src/formats/` makes the other files, each loaded when it is first used. `book.ts` lays out the PDF and `film.ts` draws the video frame by frame. A Trailbook file is a ZIP with the photos and an `album.json`.
- `src/quiz.ts` writes the quiz questions.
- `src/media.worker.ts` reads and shrinks photos. HEIC uses the browser's own support where there is one, otherwise libheif.
- `server/api.ts` holds the three lookups: `/api/reverse`, `/api/search` and `/api/highlights`. `server/local.ts` serves them together with the app. `web/api/index.php` is the same in PHP, and a test compares the two.
- `src/agent.ts` is what AI agents can do on the page, and `scripts/album.mjs` uses it from the command line.
- `scripts/help.mjs` holds the how-to and FAQ pages and `llms.txt`.
- `scripts/make-demo.mjs` draws the demo trip in `public/demo`, and `scripts/make-example.mjs` makes the finished albums in `public/example` from it.

## Before opening it to other people

- The public [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) server allows one request per second for the whole app, not per visitor. When it is busy, the app takes a stop's name from the map tiles instead, which is less exact and leaves out the country. The place search has no such fallback, so a very busy site needs its own geocoder (`NOMINATIM_URL`).
- On a web space, each visitor gets 300 new lookups per 10 minutes. The server counts them under a salted hash of the IP address and replaces both at the first new lookup after that.
- A public website may need a legal notice and a privacy policy, depending on where you live. See `OPERATOR` above.
- Albums live in one browser on one device. Clearing the browser's data deletes them, so save a Trailbook file of what you want to keep.

## Contributing

Bug reports and ideas are welcome as [issues](https://github.com/globetrotter/trailbook/issues). Please don't attach private photos: photos carry the place where they were taken. [CONTRIBUTING.md](CONTRIBUTING.md) has the details.

## License and credits

Trailbook is released under the [MIT License](LICENSE). The libraries and fonts it uses keep their own licenses, listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), tiles by [OpenFreeMap](https://openfreemap.org) and [OpenMapTiles](https://www.openmaptiles.org/), place names by [Nominatim](https://nominatim.org) or from the map tiles. Highlights come from Wikipedia under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
