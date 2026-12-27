// Notes: sample.js.md
import { makeRecipe } from '../engine/recipe.js'

export const sampleRecipe = {
  title: 'Banana bread',
  category: 'Breads',
  yield: '1 loaf, 9 × 5 in',
  prepTime: '15 min',
  cookTime: '60 min',
  intro: 'Best with bananas that have gone fully brown.',
  ingredients: `3 very ripe bananas, mashed\n1/2 cup butter, melted\n3/4 cup packed brown sugar\n2 large eggs\n1 tsp vanilla extract\n1 1/2 cups all-purpose flour\n1 tsp baking soda\n1/2 tsp salt\n1/2 cup chopped walnuts\nbutter, for greasing`,
  steps: `Heat the oven to 350°F (175°C). Grease a 9 × 5 inch loaf pan with butter.\nWhisk the melted butter and brown sugar in a large bowl until smooth. Beat in the eggs and vanilla, then stir in the mashed bananas.\nIn a second bowl, whisk the flour, baking soda and salt. Fold into the banana mixture until just combined; a few streaks of flour are fine. Fold in the walnuts.\nScrape the batter into the pan. Bake for 55 to 65 minutes, until a skewer in the center comes out clean.\nCool in the pan for 10 minutes, then turn out onto a rack and cool completely before slicing.`,
  notes: [
    ['ingredient', 8, 'story', 'Grandpa always left these out.'],
    ['step', 2, 'warning', 'Stop as soon as the flour disappears. Overmixing makes the loaf tough.'],
    ['step', 3, 'tip', 'Tent the pan with foil after 40 minutes if the top is browning too fast.'],
    ['step', 4, 'story', 'We never once managed to wait. It was always cut warm.'],
    ['recipe', 0, 'tip', 'Frozen bananas work. Thaw them and include the liquid.'],
  ],
}

/** Makes a book from typed recipes. A note is [on what: ingredient, step, top or recipe, which one, kind, text]. */
export function bookOf(typed) {
  const book = { recipes: [], ingredients: [], steps: [], notes: [] }
  for (const { notes = [], ...details } of typed) {
    const recipe = makeRecipe(details, { taken: book.recipes.map((r) => r.id) })
    const recipeId = recipe.recipes[0].id
    recipe.notes = notes.map(([on, n, kind, text], i) => ({
      id: `${recipeId} note ${i}`,
      recipeId,
      on: { ingredient: recipe.ingredients, step: recipe.steps }[on]?.[n].id ?? (on === 'top' ? on : null),
      kind,
      text,
    }))
    for (const list in book) book[list].push(...recipe[list])
  }
  return book
}

/** The recipe that a first visitor can look at. It says which salt, so that nothing in it asks for a choice. */
export const exampleBook = () => bookOf([{ ...sampleRecipe, ingredients: sampleRecipe.ingredients.replace('tsp salt', 'tsp table salt') }])
