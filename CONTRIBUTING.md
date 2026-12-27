# Working on Crumbmark

Needs [Node](https://nodejs.org) 22.12 or newer.

```sh
npm install
npm run dev       # open the site locally (offline use only works after a build)
npm test          # run the tests
npm run format    # lay the code out the standard way, with Prettier
npm run score     # how well real ingredient lines are read
npm run previews  # make the sample pages again after changing the book's design
```

Changes go through a pull request, with a test for anything new. Run `npm run format` first, because the checks fail on other layouts. Merging one updates the site: Cloudflare builds it and serves it as `wrangler.jsonc` says, with the security headers in `public/_headers`.

## Where things are

Every code file has a note beside it, such as `app.jsx.md` for `app.jsx`: its purpose, then its rules and pitfalls. Read it before changing the file, and keep it up to date. The tests check that no note is missing or left behind.

- `src/engine` reads ingredient lines and turns them into grams. Start with `recipe.js`, the recipe format.
- `src/book` makes the PDF with [Typst](https://typst.app). `pages.js` decides what is printed, `book.typ` is the layout, and `style.js` turns a style, also one that somebody made, into the settings of the layout, with one small file per lettering in `styles`. The app asks for all of it through `background.js`, which runs it in a worker.
- `src/app` is the screens, made with [Preact](https://preactjs.com). Start with `app.jsx`, which picks the screen, and `store.js`, which keeps the recipes on the device.

Before writing a small helper, look for one: `same.js` (engine), `database.js`, and in `src/app` `remember.js`, `books.js`, `one-at-a-time.js`, `chapters.jsx`, `share-parts.jsx` and `trouble.js`.

## Adding or correcting a weight

Edit [weights.json](src/engine/weights.json): one ingredient per line, with its source. King Arthur's chart is copyrighted, so add single figures with credit and never copy it as a whole.

## Online storage

Each service only shows up when the site is built with its id: `VITE_DROPBOX_APP_KEY` (a Dropbox app key), `VITE_GOOGLE_CLIENT_ID` (a Google OAuth client id) or `VITE_ONEDRIVE_CLIENT_ID` (a Microsoft application id). These are public, so they are in `.env.production`, which the tests do not read. Never add a secret. The service's addresses must also be in `public/_headers`. To add a service, start with `src/app/services.js`.
