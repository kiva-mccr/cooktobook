// Purpose: checks the amounts of a bigger or smaller batch.
import { expect, test } from 'vitest'
import { leaveOut, setPart } from '../src/engine/check.js'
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
  ['6 fingerling or 2 Yukon Gold potatoes', 2, '12 fingerling or 2 Yukon Gold potatoes', '“2 Yukon Gold” is as first written.'],
  ['1 tbsp rosemary (or one teaspoon dried)', 2, '2 tbsp rosemary (or one teaspoon dried)', '“one teaspoon dried” is as first written.'],
  ['Juice of a lemon', 2, 'Juice of a lemon', notScaled],
  ['1 heaping cup flour', 2, '1 heaping cup flour', notScaled],
  ['2 cans (28 ounces) tomatoes', 2, '2 cans (28 ounces) tomatoes', notScaled],
  ['1 cup or 8 oz cream cheese', 2, '1 cup or 8 oz cream cheese', notScaled],
])('%s, times %f, is flagged', (line, by, text, flag) => expect(scaled(line, by)).toEqual([text, flag]))

test.each([
  'One and a half cups flour',
  'one to two cups milk',
  '4 (to 5) cups flour',
  '1,25 cups butter or margarine',
  '1-½ cups milk or water',
  'quarter cup sugar',
  'couple of eggs',
  'large egg',
  '2 1/2 inch cinnamon sticks',
  '1-inch piece ginger',
  'one-third cup sugar',
])('an amount that was not understood stays as written: %s', (line) => expect(scaled(line, 2)).toEqual([line, notScaled]))

test.each(['1,5 kg flour', '1-½ cups flour', '1 heaping cup flour', '2 eggs + 1 yolk'])(
  '"No weight" in the checker does not hide a doubt: %s',
  (line) => {
    const [row] = makeRecipe({ title: 'Test', ingredients: line }).ingredients
    expect(scaleLine(leaveOut(row), 2)).toMatchObject({ before: line, flag: notScaled })
  },
)

test.each([
  ['1 onion, 2 carrots, 1 celery stalk', '“2 carrots” and “1 celery stalk” are as first written.'],
  ['1 cup butter (2 sticks)', '“2 sticks” is as first written.'],
  ['2 lbs potatoes, about 4', '“4” is as first written.'],
  ['1/2 cup egg whites (4)', '“4” is as first written.'],
  ['1 pork shoulder, 4 to 5 lbs', '“4 to 5 lbs” is as first written.'],
  ['1 cup sugar, 1/2 for dough', '“1/2 for dough” is as first written.'],
])('another number on the line is named: %s', (line, flag) => expect(scaled(line, 2)[1]).toBe(flag))

test.each([
  '2 cups 2% milk',
  '1 onion, cut into 8 wedges',
  '1 lb beef, cut into 1 x 2 inch pieces',
  '1 can (14 oz) tomatoes',
  '2 chicken breasts (6 oz each)',
  '1 cup half and half',
])('numbers that stay true are not flagged: %s', (line) => expect(scaled(line, 2)[1]).toBe(''))

test.each([
  ['half an onion', 2, '1 onion'],
  ['1 L water', 3, '3 L [3005 g] water'],
  ['2 racks baby back ribs', 0.5, '1 rack baby back ribs'],
  ['1 cube bouillon', 2, '2 cubes bouillon'],
  ['1 tub whipped topping', 2, '2 tubs whipped topping'],
  ['12 oz pkg chocolate chips', 2, '2 × 12 oz pkg [680 g] chocolate chips'],
  ['10 mg vitamin c', 2, '20 mg vitamin c'],
  ['2 1/4 tsp zest', 0.5, '1 tsp + ⅛ tsp zest'],
])('wording: %s, times %f', (line, by, text) => expect(scaled(line, by)).toEqual([text, '']))

test('other countries’ cups and spoons', () => {
  expect(measure(1, 'tablespoon', 'australian').text).toBe('1 tbsp')
  expect(measure(0.5, 'tablespoon', 'australian').text).toBe('2 tsp')
  expect(measure(0.5, 'tablespoon').text).toBe('1½ tsp')
  expect(measure(3, 'teaspoon', 'australian')).toEqual({ text: '3 tsp', rough: false })
})

test('whatever the size of the batch, spoons are within 5% or say that they are not', () => {
  const signs = { '⅛': 1 / 8, '¼': 1 / 4, '⅓': 1 / 3, '½': 1 / 2, '⅔': 2 / 3, '¾': 3 / 4 }
  const size = { cup: 48, cups: 48, tbsp: 3, tsp: 1 }
  const read = (text) =>
    text.split(' + ').reduce((sum, part) => {
      const [, whole, sign, unit] = part.match(/^(\d*)(\D?) (\w+)$/)
      return sum + (Number(whole) + (signs[sign] ?? 0)) * size[unit]
    }, 0)
  for (const [unit, amounts] of [
    ['cup', [1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1, 1.5, 4]],
    ['tablespoon', [1, 2, 3]],
    ['teaspoon', [1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2.25]],
  ]) {
    for (const amount of amounts)
      for (let by = 0.1; by <= 20; by += 0.05) {
        const want = amount * by * size[unit === 'cup' ? 'cup' : unit === 'tablespoon' ? 'tbsp' : 'tsp']
        const found = measure(amount * by, unit)
        if (!found) expect(want).toBeLessThan(1 / 8)
        else if (!found.rough)
          expect(Math.abs(read(found.text) - want) / want, `${amount} ${unit} × ${by}: ${found.text}`).toBeLessThan(0.0501)
      }
  }
})

test('numbers', () => expect([0.5, 1, 1.5, 2 / 3, 1.2, 12, 0.0625].map(formatNumber)).toEqual(['½', '1', '1½', '⅔', '1.2', '12', '0.063']))

test('two of a pound cake are two cakes', () => expect(scaled('1 pound cake, cubed', 2)).toEqual(['2 pound cakes, cubed', '']))

test.each([
  ['2# flour', 2, '4 lbs [1814 g] flour'],
  ['1 half-pint milk', 2, '2 half-pints [488 g] milk'],
  ['1 dessertspoon sugar', 2, '2 dessertspoons [17 g] sugar'],
  ['1 knob butter', 2, '2 knobs butter'],
  ['A squeeze of lemon', 2, '2 squeezes of lemon'],
])('%s, %d times, with less usual units', (line, by, expected) => expect(scaled(line, by)[0]).toBe(expected))

test('a number with a space that is corrected by hand counts whole', () => {
  const [line] = makeRecipe({ title: 'x', ingredients: '1 200 g flour' }).ingredients
  const number = setPart(line, 0, 5, 'quantity', { measures: 'us' })
  expect(scaleLine(number, 2).before).toBe('2400 g flour')
  const all = setPart(number, 6, 7, 'unit', { measures: 'us' })
  expect(all).toMatchObject({ quantity: 1200, unit: 'gram', grams: 1200 })
  expect(scaleLine(all, 2).before).toBe('2400 g')
})

test('a line is not scaled when a hand-made correction leaves a number out, or saved a unit that was not understood', () => {
  const [line] = makeRecipe({ title: 'x', ingredients: '1 200 g flour' }).ingredients
  const part = setPart(setPart(line, 0, 1, 'quantity', { measures: 'us' }), 6, 7, 'unit', { measures: 'us' })
  expect(scaleLine(part, 2)).toMatchObject({ before: '1 200 g flour', flag: expect.stringMatching(/Not scaled/) })
  expect(scaleLine({ ...part, unit: null }, 2)).toMatchObject({ before: '1 200 g flour', flag: expect.stringMatching(/Not scaled/) })
})
