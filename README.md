# CookToBook

Turns typed recipes into a typeset recipe book, with cups converted to grams. Free, and it runs entirely in your browser.

Try it on the [site](https://kiva-mccr.github.io/cooktobook/). Type your recipes, or bring them in from text or a Word file, check the weights, and make the book as a PDF. See the [roadmap](ROADMAP.md) for what comes next.

One set of recipes can hold several books, such as family recipes and cocktails. A book is a collection: a recipe can be in more than one, and a change shows in all of them.

Recipes are kept in your browser, on your device. Use "Save a backup" to keep them safe, or to move them to another device.

Optional: keep them in a spreadsheet in your own Dropbox or Google Drive too, and the same on all your devices. You can move from one to the other. The app can only open files it made itself. If the same recipe is changed in two places, both versions are kept.

## Working on it

Needs [Node](https://nodejs.org) 22.12 or newer.

```sh
npm install
npm run dev    # open the site locally (offline use only works after a build)
npm test       # run the tests
npm run score  # how well real ingredient lines are read
npm run previews  # make the sample pages again after changing the book's design
```

The recipe engine is in `src/engine`: `parse-line.js` reads an ingredient line, `weigh.js` turns it into grams, `recipe.js` is the recipe format, `check.js` corrects a line that was read wrongly, `scale.js` works out a bigger or smaller batch, `brands.js` finds the brand in a line, `pour.js` does ounces and millilitres for drinks, `sort-text.js` sorts pasted text into recipes. The PDF book is in `src/book`: `pages.js` decides what is printed, `book.typ` is the layout, `styles` holds one small file per type style, and `pdf.js` makes the PDF with [Typst](https://typst.app). The screens are in `src/app`, made with [Preact](https://preactjs.com): one file per screen, with `store.js` for what is kept on the device, `books.js` for which recipes are in which book, `units.jsx` for which units someone reads in, `remember.js` for small things the browser keeps beside the recipes, `binder.js` for what changed since the binder was printed, `bring.jsx` and `word.js` for pasted text and Word files, and these for online storage: `sheet.js` (the spreadsheet's rows), `merge.js` (what changed where), `exchange.js` (one sync, and moving), `services.js` (what a service must do), `dropbox.js`, `google.js`, `excel.js` (the file kept in Dropbox) and `sync.jsx` (the screen). To add or correct a weight, edit [weights.json](src/engine/weights.json): one ingredient per line, with its source.

A service only shows up when the site is built with its id: `VITE_DROPBOX_APP_KEY` (a Dropbox app key) or `VITE_GOOGLE_CLIENT_ID` (a Google OAuth client id). They are public, so they can be in a `.env` file. Never add a secret.

Changes go through a pull request. Merging one updates the site.

## Sources

Weights of dry ingredients come from the [King Arthur ingredient weight chart](https://www.kingarthurbaking.com/learn/ingredient-weight-chart), and of liquids from [USDA FoodData Central](https://fdc.nal.usda.gov/). Real ingredient lines for testing come from the [New York Times ingredient phrase tagger](https://github.com/NYTimes/ingredient-phrase-tagger) (Apache 2.0).

Word files are read with [mammoth](https://github.com/mwilliamson/mammoth.js) (BSD 2-Clause). The PDF is made with [typst.ts](https://github.com/Myriad-Dreamin/typst.ts) (Apache 2.0). The book fonts are Atkinson Hyperlegible, Newsreader and IBM Plex Sans, under the SIL Open Font License; the licences are in `src/book/fonts`.

## Licence

[MIT](LICENSE)
