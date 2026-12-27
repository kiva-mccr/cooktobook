# parse-line.js

Reads one typed ingredient line and says which part is which: quantity, unit, brand, ingredient, preparation. No weights here.

Numbers, units and ranges come from the parse-ingredient library. This file adds what it lacks: preparation, where each part sits, sums such as "1 cup plus 2 tbsp", package sizes, and doubts.

## Rules and pitfalls

- Never guess. When a line can be read two ways, add a doubt. A line with a doubt must not get a weight.
- `marks` point into the original line, never into the tidied copy. Always go through `span()` to translate.
- An amount at the end, "tahini (1 c)", is read by moving it to the front, so that every rule and doubt applies to it as well. Then the quantity and unit marks come after the ingredient: do not assume the amount comes first.
- The brand is taken out last. It can be in front of the ingredient, inside it or after it, so an ingredient can have two marks.
- Never call the library's convertUnit() directly: it does not know the units added here. Use convert().
- `amountsInName` are units that are also other words: "Drizzle with oil", "leaf lettuce", "20 square wrappers". Without a number they need an "of".
- Order matters in the word lists: longer phrases come before shorter ones.
