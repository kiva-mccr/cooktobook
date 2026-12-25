// Purpose: checks the amounts of a bigger or smaller batch.
import { expect, test } from 'vitest'
import { makeRecipe } from '../src/engine/recipe.js'
import { formatNumber, measure, scaleLine } from '../src/engine/scale.js'

const scaled = (line, by, measures = 'us') => {
  const [row] = makeRecipe({ title: 'Test', ingredients: line, measures }).ingredients
  const { before, grams, after, flag } = scaleLine(row, by, measures)
  return [[before, grams && `[${grams}]`].filter(Boolean).join(' ') + after, flag]
}
const notScaled = 'Not scaled. This amount is as first written.'
const uneven = 'Does not divide evenly. Round up or down.'

test.each([
  ['3/4 cup water', 2, '1½ cups [356 g] water'],
  ['1 tsp cinnamon', 3, '1 tbsp [7.8 g] cinnamon'],
  ['2 tbsp zest', 4, '½ cup zest'],
  ['1/3 cup zest', 2, '⅔ cup zest'],
  ['1/4 cup zest', 0.5, '2 tbsp zest'],
  ['1 tbsp zest', 0.5, '1½ tsp zest'],
  ['1/3 cup zest', 0.5, '2 tbsp + 2 tsp zest'],
  ['3/4 cup zest', 0.5, '¼ cup + 2 tbsp zest'],
  ['1 pinch salt', 3, '3 pinches salt'],
  ['pinch of salt', 2, '2 pinches of salt'],
  ['1 cup plus 2 tbsp milk', 2, '2¼ cups [549 g] milk'],
  ['1 packed cup brown sugar', 2, '2 cups packed [426 g] brown sugar'],
  ['1 tsp. vanilla extract', 2, '2 tsp [8.4 g] vanilla extract'],
  ['120 g flour', 2, '240 g flour'],
  ['1 lb 3 oz beef', 2, '38 oz [1077 g] beef'],
  ['2-3 carrots', 2, '4 to 6 carrots'],
  ['1 bay leaf', 2, '2 bay leaves'],
  ['2 large eggs', 0.5, '1 large egg'],
  ['1 onion, cut into 1/2-inch pieces', 2, '2 onions, cut into 1/2-inch pieces'],
  ['1 (14 oz) can tomatoes', 2, '2 (14 oz) cans [794 g] tomatoes'],
  ['4 chicken breasts, 6 oz each', 0.5, '2 chicken breasts, 6 oz each'],
  ['2 dried hot chilies', 0.5, '1 dried hot chili'],
  ['Dash cayenne', 2, '2 dashes cayenne'],
  ['1 lb salmon, cut about 2 inches thick', 2, '2 lbs [907 g] salmon, cut about 2 inches thick'],
  ['juice of 1 lemon', 2, 'juice of 2 lemons'],
  ['butter, for greasing', 2, 'butter, for greasing'],
])('%s, times %f', (line, by, text) => expect(scaled(line, by)).toEqual([text, '']))

test.each([
  ['honey (1/2 c)', 2, 'honey (1 cup) [339 g]'],
  ['Flour, 2 cups', 0.5, 'Flour, 1 cup [120 g]'],
])('an amount after the ingredient keeps the ingredient: %s', (line, by, text) => expect(scaled(line, by)).toEqual([text, '']))

test.each([
  ['1 cup (8 oz) cream cheese', '2 cups [454 g] cream cheese'],
  ['1 cup (120 g) flour', '2 cups [240 g] flour'],
  ['1 cup/240 ml milk', '2 cups [488 g] milk'],
  ['1 cup (240 ml) soy milk', '2 cups soy milk'],
])('a second measure for the old amount goes: %s', (line, text) => expect(scaled(line, 2)).toEqual([text, '']))

test.each([
  ['3 eggs', 0.5, '1½ eggs', uneven],
  ['1 (14 oz) can tomatoes', 0.5, '½ (14 oz) can [198 g] tomatoes', uneven],
  ['1/8 tsp zest', 0.5, '½ × 1/8 tsp zest', 'Too small for a measuring spoon.'],
  ['1 pinch salt', 0.5, '½ × 1 pinch salt', 'Too small to measure.'],
  ['1/8 tsp zest', 1.25, '⅛ tsp zest', 'Nearest spoon measure, not exact.'],
  ['3 potatoes (about 1 lb)', 2, '6 potatoes (about 1 lb)', '“1 lb” is as first written.'],
  ['6 fingerling or 2 Yukon Gold potatoes', 2, '12 fingerling or 2 Yukon Gold potatoes', '“2 Yukon” is as first written.'],
  ['1 tbsp rosemary (or one teaspoon dried)', 2, '2 tbsp rosemary (or one teaspoon dried)', '“one teaspoon” is as first written.'],
  ['Juice of a lemon', 2, 'Juice of a lemon', notScaled],
  ['1 heaping cup flour', 2, '1 heaping cup flour', notScaled],
  ['2 cans (28 ounces) tomatoes', 2, '2 cans (28 ounces) tomatoes', notScaled],
  ['1 cup or 8 oz cream cheese', 2, '1 cup or 8 oz cream cheese', notScaled],
])('%s, times %f, is flagged', (line, by, text, flag) => expect(scaled(line, by)).toEqual([text, flag]))

test('other countries’ cups and spoons', () => {
  expect(measure(1, 'tablespoon', 'australian').text).toBe('1 tbsp')
  expect(measure(0.5, 'tablespoon', 'australian').text).toBe('2 tsp')
  expect(measure(0.5, 'tablespoon').text).toBe('1½ tsp')
})

test('whatever the size of the batch, spoons are within 5% or say that they are not', () => {
  const signs = { '⅛': 1 / 8, '¼': 1 / 4, '⅓': 1 / 3, '½': 1 / 2, '⅔': 2 / 3, '¾': 3 / 4 }
  const size = { cup: 48, cups: 48, tbsp: 3, tsp: 1 }
  const read = (text) => text.split(' + ').reduce((sum, part) => {
    const [, whole, sign, unit] = part.match(/^(\d*)(\D?) (\w+)$/)
    return sum + (Number(whole) + (signs[sign] ?? 0)) * size[unit]
  }, 0)
  for (const [unit, amounts] of [['cup', [1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1, 1.5, 4]], ['tablespoon', [1, 2, 3]], ['teaspoon', [1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2.25]]]) {
    for (const amount of amounts) for (let by = 0.1; by <= 20; by += 0.05) {
      const want = amount * by * size[unit === 'cup' ? 'cup' : unit === 'tablespoon' ? 'tbsp' : 'tsp']
      const found = measure(amount * by, unit)
      if (!found) expect(want).toBeLessThan(1 / 8)
      else if (!found.rough) expect(Math.abs(read(found.text) - want) / want, `${amount} ${unit} × ${by}: ${found.text}`).toBeLessThan(0.0501)
    }
  }
})

test('numbers', () => expect([0.5, 1, 1.5, 2 / 3, 1.2, 12, 0.0625].map(formatNumber)).toEqual(['½', '1', '1½', '⅔', '1.2', '12', '0.063']))
