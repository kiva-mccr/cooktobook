# cooking.js

What the view for cooking needs: a screen that stays on, and where the cook was. The view itself is recipe.jsx with `cooking`.

## Rules and pitfalls

- The browser lets go of the screen whenever the page is out of sight, so it is asked again when the page is back.
- The browser may refuse, such as when the battery is low. Only say that the screen stays on when it does.
- Phones close pages in the background. The batch size is kept too, because opening again with the amounts of another batch would ruin the food.
