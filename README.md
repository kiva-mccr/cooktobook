# CookToBook

Turns typed recipes into a typeset recipe book, with cups converted to grams. Free, and it runs entirely in your browser.

Try it on the [site](https://kiva-mccr.github.io/cooktobook/). Type your recipes, or bring them in from text or a Word file, check the weights, and make the book as a PDF. See the [roadmap](ROADMAP.md) for what comes next.

One set of recipes can hold several books, such as family recipes and cocktails. A book is a collection: a recipe can be in more than one, and a change shows in all of them.

Make your own style for the book: lettering or a font file of your own, size, color and units, with a sample page beside it. Or copy a request into any AI you use, and paste its answer back.

Recipes are kept in your browser, on your device. Use "Save a backup" to keep them safe, or to move them to another device.

Optional: Google Drive sync keeps them in a spreadsheet in your own Drive too, and the same on all your devices. The app can only open files it made itself. If the same recipe is changed in two places, both versions are kept.

## Working on it

Needs [Node](https://nodejs.org) 22.12 or newer.

```sh
npm install
npm run dev    # open the site locally (offline use only works after a build)
npm test       # run the tests
npm run score  # how well real ingredient lines are read
npm run previews  # make the sample pages again after changing the book's design
```

The recipe engine is in `src/engine`: `parse-line.js` reads an ingredient line, `weigh.js` turns it into grams, `recipe.js` is the recipe format, `check.js` corrects a line that was read wrongly, `scale.js` works out a bigger or smaller batch, `brands.js` finds the brand in a line, `pour.js` does ounces and millilitres for drinks, `sort-text.js` sorts pasted text into recipes. The PDF book is in `src/book`: `pages.js` decides what is printed, `book.typ` is the layout, `styles` holds one small file per lettering, `style.js` turns a style (also one that somebody made) into the layout's settings, `own-fonts.js` keeps fonts people add, and `pdf.js` makes the PDF and the sample page with [Typst](https://typst.app). The screens are in `src/app`, made with [Preact](https://preactjs.com): one file per screen, with `store.js` for what is kept on the device, `books.js` for which recipes are in which book, `units.jsx` for which units someone reads in, `style.jsx`, `sample.jsx` and `ask-ai.js` for making your own style, `remember.js` for small things the browser keeps beside the recipes, `binder.js` for what changed since the binder was printed, `bring.jsx` and `word.js` for pasted text and Word files, and four for Google Drive: `sheet.js` (the spreadsheet's rows), `merge.js` (what changed where), `drive.js` (talking to Google) and `sync.jsx` (the screen). To add or correct a weight, edit [weights.json](src/engine/weights.json): one ingredient per line, with its source.

Google Drive only shows up when the site is built with `VITE_GOOGLE_CLIENT_ID`, a Google OAuth client id. It is public, so it can be in a `.env` file. Never add a client secret.

Changes go through a pull request. Merging one updates the site.

## Sources

Weights of dry ingredients come from the [King Arthur ingredient weight chart](https://www.kingarthurbaking.com/learn/ingredient-weight-chart), and of liquids from [USDA FoodData Central](https://fdc.nal.usda.gov/). Real ingredient lines for testing come from the [New York Times ingredient phrase tagger](https://github.com/NYTimes/ingredient-phrase-tagger) (Apache 2.0).

Word files are read with [mammoth](https://github.com/mwilliamson/mammoth.js) (BSD 2-Clause). The PDF is made with [typst.ts](https://github.com/Myriad-Dreamin/typst.ts) (Apache 2.0). The book fonts are Atkinson Hyperlegible, Newsreader, IBM Plex Sans, Source Serif 4, Source Sans 3, EB Garamond, Fraunces, Figtree and Courier Prime, under the SIL Open Font License; the licences are in `src/book/fonts`.

## Licence

[MIT](LICENSE)
