# scale.js

Works out an ingredient line for a bigger or smaller batch, in amounts that cups and spoons can measure. The saved recipe never changes.

Our own, because the libraries tried (recipe-scale-conv, ingredient-math) print half of ⅓ cup as "0.17 cup" and flag nothing.

## Rules and pitfalls

- Never guess. A line that was not read with certainty prints as written and says it is not scaled.
- Only the amount is replaced. It may come after the ingredient: "honey (1 c)".
- Weights are scaled and never rounded to fit a spoon.
- Any other number left on the line ("3 potatoes, about 1 lb") is named in the flag, unless it is a known harmless one, such as "1-inch pieces". A second amount must never pass as scaled. The same goes for amounts in words.
- `reason` holds only the first doubt about a line, and "No weight" wipes it. So the doubts are worked out again here.
- Cups and spoons are compared in teaspoons. How many go in a cup differs per country.
