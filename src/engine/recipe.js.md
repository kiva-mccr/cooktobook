# recipe.js

The recipe format. A book is four lists: recipes, ingredients, steps and notes. They are also four tabs of the Google spreadsheet (app/sheet.js), so every row is flat apart from marks, size and also.

## Rules and pitfalls

- `original` is what the book prints. The parts next to it are the source of truth for weights and never change on their own.
- Rows keep their id when they are edited or moved, because notes point at it.
- Changing a field here means migrating saved recipes. Add, do not rename.
- What can be used instead of an ingredient is rows of its own, right behind it: `swap` is "or" for what to use, "and" for what goes with that, and "make" for a recipe, whose title is then in `original`. So they are weighed and scaled like any line. Read them with withSwaps().
- `link` is the key of that recipe's record. It is missing until the recipe is found, by its title (see app/links.js).
