// Purpose: four sample recipes that use everything the book can print.
import { makeRecipe } from '../../src/engine/recipe.js'

const samples = [
  {
    title: 'Banana bread', category: 'Breads', yield: '1 loaf, 9 × 5 in', prepTime: '15 min', cookTime: '60 min',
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
  },
  {
    title: 'Overnight cinnamon rolls', category: 'Breads', yield: '12 rolls', prepTime: '50 min, plus overnight', cookTime: '28 min', source: 'Aunt Jo',
    intro: 'Shape them the night before and bake them for breakfast.',
    ingredients: `For the dough:\n1 cup whole milk, warm\n2 1/4 tsp active dry yeast\n1/3 cup granulated sugar\n4 cups all-purpose flour\n1 tsp salt\n2 large eggs\n1/3 cup butter, softened\nFor the filling:\n1 cup packed brown sugar\n2 tbsp cinnamon\n1/4 tsp ground cloves\n1/3 cup butter, very soft\nFor the icing:\n4 oz cream cheese, softened\n1 cup confectioners' sugar\n2 tbsp whole milk\n1/2 tsp vanilla extract`,
    steps: `Stir the warm milk, yeast and a spoonful of the sugar together in a large bowl. Leave for 10 minutes, until foamy.\nAdd the rest of the sugar, the flour, salt and eggs. Mix to a rough dough, then knead for 5 minutes.\nWork in the soft butter a little at a time. Knead for another 8 minutes, until the dough is smooth and pulls away from the bowl.\nCover and leave somewhere warm until doubled, about 1 hour and 30 minutes.\nMix the brown sugar, cinnamon and cloves for the filling.\nRoll the dough out on a floured counter to a rectangle about 18 × 14 inches. Spread it with the very soft butter right to the edges, then scatter over the sugar mixture and press it in lightly.\nRoll up tightly from a long side. Cut into 12 pieces with a length of thread and set them cut side up in a buttered 13 × 9 inch pan.\nCover the pan tightly and put it in the fridge overnight, or for up to 16 hours.\nIn the morning, take the pan out and leave it at room temperature for 1 hour, until the rolls look puffy.\nHeat the oven to 350°F (175°C). Bake for 26 to 30 minutes, until golden and set in the middle.\nBeat the cream cheese until smooth, then beat in the confectioners' sugar, milk and vanilla. Spread over the rolls while they are still warm.`,
    notes: [
      ['step', 0, 'warning', 'The milk should feel barely warm on your wrist. Hotter than that kills the yeast.'],
      ['step', 6, 'tip', 'Unflavored dental floss cuts cleaner than a knife.'],
      ['step', 10, 'story', 'The corner pieces are spoken for. They always have been.'],
    ],
  },
  {
    title: 'Buttermilk pancakes', category: 'Breakfast', yield: 'About 12', prepTime: '10 min', cookTime: '20 min',
    intro: 'Lumpy batter makes the lightest pancakes.',
    ingredients: `2 cups all-purpose flour\n2 tbsp granulated sugar\n2 tsp baking powder\n1 tsp baking soda\n1/2 tsp salt\n2 cups buttermilk\n2 large eggs\n1/4 cup butter, melted`,
    steps: `Whisk the flour, sugar, baking powder, baking soda and salt in a large bowl.\nWhisk the buttermilk, eggs and melted butter in a jug. Pour into the dry ingredients and stir until barely mixed.\nHeat a lightly buttered pan over medium heat. Cook 1/4 cup of batter at a time, turning when bubbles break on top.`,
    notes: [['step', 1, 'tip', 'Leave the batter to stand for 10 minutes while the pan heats.']],
  },
  {
    title: 'Oatmeal raisin cookies', category: 'Cookies', yield: '24 cookies', prepTime: '20 min', cookTime: '12 min',
    intro: 'Chewy in the middle, crisp at the edge.',
    ingredients: `1 cup butter, softened\n1 cup packed brown sugar\n1/2 cup granulated sugar\n2 large eggs\n1 tsp vanilla extract\n1 1/2 cups all-purpose flour\n1 tsp baking soda\n1 tsp cinnamon\n1/2 tsp salt\n3 cups old-fashioned rolled oats\n1 cup raisins`,
    steps: `Heat the oven to 350°F (175°C). Line two baking sheets with parchment.\nBeat the butter and both sugars until fluffy. Beat in the eggs and vanilla.\nStir in the flour, baking soda, cinnamon and salt, then the oats and raisins.\nDrop heaped tablespoons onto the sheets, 2 inches apart. Bake for 10 to 12 minutes, until golden at the edges.`,
    notes: [['step', 3, 'warning', 'They look underdone when they are ready. They firm up as they cool.']],
  },
]

/** Makes a book from typed recipes. A note is [on what: ingredient, step, top or recipe, which one, kind, text]. */
export function sampleBook(typed = samples) {
  const book = { recipes: [], ingredients: [], steps: [], notes: [] }
  for (const { notes = [], ...details } of typed) {
    const recipe = makeRecipe(details, { taken: book.recipes.map((r) => r.id) })
    const recipeId = recipe.recipes[0].id
    recipe.notes = notes.map(([on, n, kind, text], i) => ({ id: `${recipeId} note ${i}`, recipeId, on: { ingredient: recipe.ingredients, step: recipe.steps }[on]?.[n].id ?? (on === 'top' ? on : null), kind, text }))
    for (const list in book) book[list].push(...recipe[list])
  }
  return book
}
