# Crumbmark

**Type a recipe. Print a book.**

Crumbmark turns the recipes you type into a typeset cookbook, and adds the weight in grams beside your cups and spoons. It is free, needs no account, and runs in your browser.

**[Open Crumbmark](https://crumbmark.kivamccr.xyz/)**

![The same banana bread recipe printed in the two type styles, with grams beside the cups](docs/pages.webp)

## What it does

- **Keeps your words.** Write ingredients the way you always do. "1 1/2 cups all-purpose flour" prints as "1½ cups **180 g** all-purpose flour".
- **Never guesses a weight.** If it isn't sure what an ingredient is, it asks you or leaves the weight out.
- **Brings in what you have.** Paste recipes as text or open a Word file, one recipe or a whole collection. Or take a photo of a printed page: it is read on your own device, and you check the amounts it isn't sure of.
- **Makes a real book.** You get a PDF with chapters, a table of contents and indexes, in two type styles or one you make yourself, on letter or A4. You see your own pages before you print.
- **Lets you design it.** Choose the lettering or add your own font, pick a color, size and units, and see a sample page change as you go. Any AI you use can choose for you, by copy and paste.
- **Works with a binder.** When a recipe changes, print only the sheets that changed.
- **Scales a recipe.** Half, double or a size of your own, with the amounts inside the steps and a word on oven, pans and time.
- **Remembers what you can swap.** Note what to use instead of an ingredient, or link to the recipe that makes it.
- **Holds several books.** One recipe can be in both the family book and the holiday book, and a change shows in both.
- **Speaks your units.** Cups, weights or both, in grams or ounces, and °C and centimeters beside °F and inches. Cocktails can be in ounces, millilitres or both.
- **Shares by link.** Send a friend one recipe. The recipe is inside the link, so nothing is stored online.
- **Keeps up with friends.** Share a whole book through your own Dropbox, and friends see it change. They need no account.

## Your recipes stay yours

Recipes are kept in your browser, on your device. Nothing is uploaded unless you ask for it, and we never see them. But clearing your browser's data deletes them, so save a backup now and then: tap **Kept on this device** at the end of your list. The backup file also moves your recipes to another device.

To have them on all your devices, connect your own Dropbox with **Sync**. They then go to your Dropbox and nowhere else.

## Where it stands

Crumbmark is new. It needs an up-to-date browser. It has been tested in Chromium (the browser that Chrome and Edge are built on), in Firefox and in the engine of Safari, all on a computer, and hardly yet on real phones. The [roadmap](ROADMAP.md) has what comes next, with the known problems.

Found a weight that looks wrong, or a line it misread? [Open an issue](https://github.com/kiva-mccr/crumbmark/issues). To work on the code, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

- **Weights:** the [King Arthur ingredient weight chart](https://www.kingarthurbaking.com/learn/ingredient-weight-chart) for dry ingredients and [USDA FoodData Central](https://fdc.nal.usda.gov/) for liquids. Each fills gaps in the other.
- **Suggested swaps:** single figures from [King Arthur Baking](https://www.kingarthurbaking.com/blog/2019/01/28/how-to-substitute-for-buttermilk/), [North Dakota State University](https://www.ndsu.edu/agriculture/extension/publications/ingredient-substitutions) and [Colorado State University](https://extension.colostate.edu/resource/ingredient-substitutions), each named beside its swap.
- **PDF:** [Typst](https://typst.app), through [typst.ts](https://github.com/Myriad-Dreamin/typst.ts) (Apache 2.0).
- **Word files:** [mammoth](https://github.com/mwilliamson/mammoth.js) (BSD 2-Clause).
- **Photos:** [PaddleOCR.js](https://github.com/PaddlePaddle/PaddleOCR) and its PP-OCRv6 models (Apache 2.0), run by [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT).
- **Book fonts:** Atkinson Hyperlegible, Newsreader, IBM Plex Sans, Source Serif 4, Source Sans 3, EB Garamond, Fraunces, Figtree and Courier Prime, and for other alphabets and emoji Noto Sans and Noto Emoji (SIL Open Font License, [licences here](src/book/fonts)).
- **Test data:** ingredient lines from the [New York Times ingredient phrase tagger](https://github.com/NYTimes/ingredient-phrase-tagger) (Apache 2.0).

Crumbmark itself is under the [MIT licence](LICENSE).
