# pages.js

Turns saved recipes into what the book prints: chapters, lines with their weights, indexes and the measuring page. No typesetting here.

## Rules and pitfalls

- The original line is printed as typed, with the weight added after the amount. The only change is that "1/2" becomes "½".
- Grams typed by the cook are already in the line, so nothing is added there, unless they are for one of several: "2 (400 g) cans" gets 800 g. Ounces do get grams: "1 cup (8 oz) cream cheese".
- `units` can leave out the amount as typed ("240 g flour") or what is beside it ("2 cups flour"). A line that has only one of the two prints that one. Nothing here changes the saved line.
- Someone who weighs in ounces gets them beside typed grams too, and none beside typed ounces. Under half an ounce the line stays as typed.
- What is beside the amount is in `grams`, also when it is ounces or millilitres.
- With the usual units a page must stay exactly the same, key by key: binder.js compares it with what was printed. So `alone` is only there when it is true. The same goes for `rtl`, for a recipe that is mostly in Hebrew or Arabic.
- Temperatures and sizes in the ingredients, method, notes and intro go through `wordsOf`, which also puts signs around what it worked out (engine/metric.js).
- The index uses the cook's own words, because one table entry covers several foods: "active dry yeast" is weighed as "instant yeast".
- `only` prints a few sheets of a binder (see src/app/binder.js). Its contents and measuring lists come from there, because the binder may still hold an older sheet of a recipe.
- A chapter's `opener` is the page before it: null for none, or the recipes it lists. In a binder that list is the chapter's contents sheet, so it is then not in `contents` too.
- What can be used instead is in `swaps` of its line, which is only there when there is something. A linked recipe has the id `to` (see wholeBook in app/store.js) when it is in this book, and otherwise prints as only a title. The index leaves swaps out.
- `batch` prints one recipe on its own, for that many batches. A book never holds scaled recipes, and nothing about batches may show in what a book prints: binder.js would take every sheet for changed. So `baking`, the box under the baking step, is only there for a batch.
