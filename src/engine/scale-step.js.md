# scale-step.js

Works out the ingredient amounts inside a step for a bigger or smaller batch. The saved step never changes.

Our own, because no library does it for plain sentences: sharp-recipe-parser reads only times and temperatures there, and Cooklang needs every amount marked up.

## Rules and pitfalls

- Never guess. An amount changes only when the food right after it is in this recipe's ingredient list, and that line is scaled too. Any other amount with a measure stays as written and is named in `left`.
- A short name may stand for a longer one in the list: "1 cup onions" for "green onions". In a sample of public recipes that was nearly always what the writer meant. The exceptions are other foods, such as butter and peanut butter, and are listed in `otherFoods`. Add to it only for a food that steps often use without listing it.
- What is for each piece or each time ("1 tbsp at a time", "½ cup on each") is right in any batch, so it stays and is not named. The same goes for pans. When it is not certain that an amount is for each piece, it is named.
- "2 cups flour mixture" and "1 cup pasta water" are not flour and pasta. So the word after the food must be one that can follow it (`goesOn`).
- A long step is read a piece at a time (`reach`). Without that, thousands of numbers or spaces would freeze the page.
- The new amount itself comes from scaleLine(), so it always reads like the list.
