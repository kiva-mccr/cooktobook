# weigh.js

Turns a read ingredient line into grams, or says why not.

The figures are in weights.json, one ingredient per line. King Arthur's chart is used for dry ingredients and USDA FoodData Central for liquids; the other one fills gaps. `fdcId` links to the food at `https://fdc.nal.usda.gov/food-details/<fdcId>/nutrients`, for nutrition later.

## Rules and pitfalls

- Never guess. No exact name match, a doubt, or an unknown preparation means no weight. A missing weight is harmless; a wrong one ruins a recipe.
- "1 cup chopped pecans" is measured chopped, "1 cup pecans, chopped" is measured whole. So only words before the ingredient pick the figure.
- `short` holds names that mean the entry only by the spoon and with nothing said about them: "1 tsp oregano" is dried, "oregano, chopped" is not.
- `alone` entries stand for several foods, so any remark after the name, such as "chopped nuts (I use almonds)", means no weight.
- A brand can be another food on the scale: "Better Than Bouillon chicken stock" is a paste. So a brand that is not in the table is never weighed as the plain food by itself; the user is asked, and check.js remembers the answer.
- King Arthur's chart is copyrighted: add single figures with credit, never copy it wholesale.
- Do not round here. formatGrams() rounds for printing only.
