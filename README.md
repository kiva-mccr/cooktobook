# CookToBook

Turns typed recipes into a typeset recipe book, with cups converted to grams. Free, and it runs entirely in your browser.

**Not ready to use yet.** See the [roadmap](ROADMAP.md) for what comes next, and the [site](https://kiva-mccr.github.io/cooktobook/) for where it will live.

## Working on it

Needs [Node](https://nodejs.org) 22.12 or newer.

```sh
npm install
npm run dev    # open the site locally
npm test       # run the tests
npm run score  # how well real ingredient lines are read
```

The recipe engine is in `src/engine`: `parse-line.js` reads an ingredient line, `weigh.js` turns it into grams, `recipe.js` is the recipe format. The PDF book is in `src/book`: `pages.js` decides what is printed, `book.typ` is the layout, `styles` holds one small file per type style, and `pdf.js` makes the PDF with [Typst](https://typst.app). To add or correct a weight, edit [weights.json](src/engine/weights.json): one ingredient per line, with its source.

Changes go through a pull request. Merging one updates the site.

## Sources

Weights of dry ingredients come from the [King Arthur ingredient weight chart](https://www.kingarthurbaking.com/learn/ingredient-weight-chart), and of liquids from [USDA FoodData Central](https://fdc.nal.usda.gov/). Real ingredient lines for testing come from the [New York Times ingredient phrase tagger](https://github.com/NYTimes/ingredient-phrase-tagger) (Apache 2.0).

The PDF is made with [typst.ts](https://github.com/Myriad-Dreamin/typst.ts) (Apache 2.0). The book fonts are Atkinson Hyperlegible, Newsreader and IBM Plex Sans, under the SIL Open Font License; the licences are in `src/book/fonts`.

## Licence

[MIT](LICENSE)
