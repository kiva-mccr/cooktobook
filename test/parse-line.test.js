// Purpose: checks how single ingredient lines are read, and that the score on
// 300 real lines does not drop.
//
// Rules and pitfalls:
// - A line that was once read wrongly gets a row here before it is fixed.
import { expect, test } from 'vitest'
import { parseLine } from '../src/engine/parse-line.js'
import { score } from './score.js'

test.each([
  // line, quantity, largest quantity, unit, ingredient, preparation
  ['1 cup all-purpose flour, sifted', 1, null, 'cup', 'all-purpose flour', 'sifted'],
  ['1 cup sifted all-purpose flour', 1, null, 'cup', 'all-purpose flour', 'sifted'],
  ['½ cup butter, melted', 0.5, null, 'cup', 'butter', 'melted'],
  ['1½ cups packed brown sugar', 1.5, null, 'cup', 'brown sugar', 'packed'],
  ['1 packed cup brown sugar', 1, null, 'cup', 'brown sugar', 'packed'],
  ['1 cup chopped pecans', 1, null, 'cup', 'pecans', 'chopped'],
  ['2 c. flour', 2, null, 'cup', 'flour', ''],
  ['3 T. sugar', 3, null, 'tablespoon', 'sugar', ''],
  ['3 T sugar', 3, null, 'tablespoon', 'sugar', ''],
  ['1 t salt', 1, null, 'teaspoon', 'salt', ''],
  ['2 Tbs. butter', 2, null, 'tablespoon', 'butter', ''],
  ['1 pkg. dry yeast', 1, null, 'package', 'dry yeast', ''],
  ['1 stick butter', 1, null, 'stick', 'butter', ''],
  ['One cup milk', 1, null, 'cup', 'milk', ''],
  ['a cup of sugar', 1, null, 'cup', 'sugar', ''],
  ['Half a cup of sugar', 0.5, null, 'cup', 'sugar', ''],
  ['1 and 1/2 cups milk', 1.5, null, 'cup', 'milk', ''],
  ['about 2 cups water', 2, null, 'cup', 'water', ''],
  ['• 2 cups water', 2, null, 'cup', 'water', ''],
  ['1/2 to 3/4 cup sugar', 0.5, 0.75, 'cup', 'sugar', ''],
  ['2–3 carrots', 2, 3, null, 'carrots', ''],
  ['2# flour', 2, null, 'pound', 'flour', ''],
  ['1 000 g flour', 1000, null, 'gram', 'flour', ''],
  ['10 000 ml water', 10000, null, 'milliliter', 'water', ''],
  ['2 400 g cans tomatoes', 2, null, 'can', 'tomatoes', ''],
  ['one pound four ounces flour', 1.25, null, 'pound', 'flour', ''],
  ['One pound and fifteen ounces flour', 1.9375, null, 'pound', 'flour', ''],
  ['1 cup plus two tablespoons sugar', 1.125, null, 'cup', 'sugar', ''],
  ['8 ounces Gruyère, about 2 loosely packed cups', 8, null, 'ounce', 'Gruyère', 'about 2 loosely packed cups'],
  ['3 ounces baby spinach (3 packed cups)', 3, null, 'ounce', 'baby spinach', '(3 packed cups)'],
  ['1 packed cup brown sugar, about 2 small handfuls', 1, null, 'cup', 'brown sugar', 'packed, about 2 small handfuls'],
  ['8 fl. oz. milk', 8, null, 'fluid ounce', 'milk', ''],
  ['1 kilo potatoes', 1, null, 'kilogram', 'potatoes', ''],
  ['2 tbspn butter', 2, null, 'tablespoon', 'butter', ''],
  ['2 table spoons butter', 2, null, 'tablespoon', 'butter', ''],
  ['1 dessertspoon sugar', 1, null, 'dessertspoon', 'sugar', ''],
  ['1 half-pint cream', 1, null, 'half pint', 'cream', ''],
  ['half pint cream', 0.5, null, 'pint', 'cream', ''],
  ['3 squares unsweetened chocolate, melted', 3, null, 'square', 'unsweetened chocolate', 'melted'],
  ['a knob of butter', 1, null, 'knob', 'butter', ''],
  ['Drizzle of olive oil', null, null, 'drizzle', 'olive oil', ''],
  // Words that are not always a unit.
  ['20 square wonton wrappers', 20, null, null, 'square wonton wrappers', ''],
  ['1 leaf lettuce', 1, null, null, 'leaf lettuce', ''],
  ['1 4-inch-square piece konbu', 1, null, null, 'square piece konbu', ''],
  ['1 square baking dish', 1, null, null, 'square baking dish', ''],
  ['1 square baking chocolate', 1, null, 'square', 'baking chocolate', ''],
  ['6 leaves, torn', 6, null, null, 'leaves', 'torn'],
  ['squeeze of 1/2 lemon', 0.5, null, null, 'lemon', 'squeeze of'],
  ['half-pint milk', 0.5, null, 'pint', 'milk', ''],
  ['2# 4 oz beef', 2.25, null, 'pound', 'beef', ''],
  ['1 cube steak', 1, null, null, 'cube steak', ''],
  ['Drizzle with olive oil', null, null, null, 'Drizzle with olive oil', ''],
  ['2 large eggs', 2, null, null, 'large eggs', ''],
  ['2 large cloves garlic, minced', 2, null, 'clove', 'garlic', 'minced'],
  ['a pinch of salt', 1, null, 'pinch', 'salt', ''],
  ['butter, for greasing', null, null, null, 'butter', 'for greasing'],
  ['butter for greasing', null, null, null, 'butter', 'for greasing'],
  ['salt to taste', null, null, null, 'salt', 'to taste'],
  ['Juice of 1 lemon', 1, null, null, 'lemon', 'Juice of'],
  ['180g flour', 180, null, 'gram', 'flour', ''],
  ['1/2cup sugar', 0.5, null, 'cup', 'sugar', ''],
  ['½tsp vanilla', 0.5, null, 'teaspoon', 'vanilla', ''],
  ['1-1/2 cups flour', 1.5, null, 'cup', 'flour', ''],
  ['1/2-3/4 cup flour', 0.5, 0.75, 'cup', 'flour', ''],
  ['1 - 2 tsp salt', 1, 2, 'teaspoon', 'salt', ''],
  ['1,000 g flour', 1000, null, 'gram', 'flour', ''],
  ['1 lg. can evaporated milk', 1, null, 'can', 'evaporated milk', ''],
  ['12 oz. bag chocolate chips', 12, null, 'ounce', 'chocolate chips', ''],
  // A stray dot, and the amount at the end.
  ['3. c. sugar', 3, null, 'cup', 'sugar', ''],
  ['1/2. tsp. vanilla', 0.5, null, 'teaspoon', 'vanilla', ''],
  ['2. lb beef', 2, null, 'pound', 'beef', ''],
  ['honey (½ c)', 0.5, null, 'cup', 'honey', ''],
  ['• Honey, 2 tbsp', 2, null, 'tablespoon', 'Honey', ''],
  ['Flour - 2 cups', 2, null, 'cup', 'Flour', ''],
  ['Flour, 1 - 2 cups', 1, 2, 'cup', 'Flour', ''],
  ['milk (about 1/4 to 1/2 c.)', 0.25, 0.5, 'cup', 'milk', ''],
  ['chopped walnuts (1 c)', 1, null, 'cup', 'walnuts', 'chopped'],
  ['butter for the pan (1 tbsp)', 1, null, 'tablespoon', 'butter', 'for the pan'],
  ['garlic (3 cloves)', 3, null, 'clove', 'garlic', ''],
  ['1. T-bone steak', 1, null, null, 'T-bone steak', ''],
  ['eggs (2)', null, null, null, 'eggs', '(2)'],
  ['1 cup 2% milk', 1, null, 'cup', '2% milk', ''],
])('%s', (line, quantity, quantityMax, unit, ingredient, preparation) => {
  expect(parseLine(line)).toMatchObject({ kind: 'ingredient', quantity, quantityMax, unit, ingredient, preparation, doubts: [] })
})

test('sums are added up instead of stopping at the first amount', () => {
  expect(parseLine('1 cup plus 2 tbsp milk')).toMatchObject({ quantity: expect.closeTo(1.125, 3), unit: 'cup', ingredient: 'milk' })
  expect(parseLine('3/4 cup + 2 tablespoons sugar')).toMatchObject({ quantity: expect.closeTo(0.875, 3), unit: 'cup', ingredient: 'sugar' })
  expect(parseLine('2 lb 3 oz beef')).toMatchObject({ quantity: expect.closeTo(2.1875, 3), unit: 'pound', ingredient: 'beef' })
})

test.each(['1 (14 oz) can tomatoes', '1 14-ounce can tomatoes', 'One 14-oz. can tomatoes', '1 can (14 oz) tomatoes'])(
  'package size: %s',
  (line) => {
    expect(parseLine(line)).toMatchObject({
      quantity: 1,
      unit: 'can',
      size: { quantity: 14, unit: 'ounce' },
      ingredient: 'tomatoes',
      doubts: [],
    })
  },
)

test('a weight the writer already gave is kept', () => {
  expect(parseLine('1 1/2 cups (180g) flour')).toMatchObject({
    quantity: 1.5,
    unit: 'cup',
    also: { quantity: 180, unit: 'gram' },
    ingredient: 'flour',
  })
})

test.each([
  '1/2 cup butter or margarine',
  '1/2 cup butter (or margarine)',
  '1 cup lard, butter, or shortening',
  '4 tablespoons butter, plus 1 teaspoon for the pan',
  '1 heaping cup flour',
  '1 1/2 c. (heaping) flour',
  '1,5 cups flour',
  '2 cans (28 ounces) tomatoes',
  '1 cup each: flour, sugar',
  '4 1/2-ounce slices ham',
  '5 ounces plus 1 tablespoon butter',
  '1 cup salt and pepper',
  '3. cup of sugar',
  '7. cup sugar',
  '1. Flour, 2 cups',
  '2% milk, 1 cup',
  'flour, one and a half cups',
  'flour, 2 sifted cups',
  'sugar, 1 cup (brown)',
  'rice, 1 cup cooked',
  'butter, softened, sugar (1 cup)',
  'butter for the pan, sugar, 1 cup',
  'sugar - brown - 1 cup',
  '3. stick butter',
  'milk (1 c?)',
  'flour (1 heaping cup)',
  'Flour, 1,5 cups',
  'butter or margarine (1 c)',
  'butter and sugar (1 c)',
  'cumin, cloves (1 t. each)',
  'water (1 cup) and sugar',
  'sugar, 1 cup, divided',
])('in doubt: %s', (line) => {
  expect(parseLine(line).doubts).not.toEqual([])
})

test('section headings are not ingredients', () => {
  expect(parseLine('For the dough:')).toMatchObject({ kind: 'section', ingredient: 'For the dough' })
  expect(parseLine('Filling:')).toMatchObject({ kind: 'section' })
})

test('marks show where each part sits in the original line', () => {
  const line = '  One cup plus 2 T. finely chopped pecans, toasted'
  const parts = parseLine(line).marks.map((m) => [m.part, line.slice(m.start, m.end)])
  expect(parts).toEqual([
    ['quantity', 'One'],
    ['unit', 'cup'],
    ['quantity', '2'],
    ['unit', 'T.'],
    ['preparation', 'finely chopped'],
    ['ingredient', 'pecans'],
    ['preparation', 'toasted'],
  ])
})

test('marks of an amount at the end stay in the order of the line', () => {
  const line = '• chopped pecans, toasted (about 1 c)'
  expect(parseLine(line).marks.map((m) => [m.part, line.slice(m.start, m.end)])).toEqual([
    ['preparation', 'chopped'],
    ['ingredient', 'pecans'],
    ['preparation', 'toasted'],
    ['quantity', '1'],
    ['unit', 'c'],
  ])
})

test.each(['', '   ', '-', '1', '1 cup', '(', '½'])('odd input does not crash: "%s"', (line) => {
  expect(parseLine(line).original).toBe(line)
})

test('300 real lines: the score holds, and marks never overlap', () => {
  const { total, misses } = score()
  expect(total).toBe(300)
  expect(misses.amount.length).toBeLessThanOrEqual(1)
  expect(misses.ingredient.length).toBeLessThanOrEqual(7)
  expect(misses.risky.length).toBeLessThanOrEqual(2)
  for (const { marks } of score().results) {
    for (const [i, m] of marks.entries()) {
      expect(m.end).toBeGreaterThan(m.start)
      if (i) expect(m.start).toBeGreaterThanOrEqual(marks[i - 1].end)
    }
  }
})

test.each([
  '🧈 1 cup butter',
  '🧈1 cup butter',
  '👩‍🍳❤️ 1 cup butter',
  '1️⃣ 1 cup butter',
  '1 cup butter 🧈',
  '1 cup 🧈 butter',
  '✓ 1 cup butter',
  '🧈 butter, 1 cup',
  'butter 🧈 (1 cup)',
])('an emoji changes nothing: %s', (line) => {
  const read = parseLine(line)
  expect(read).toMatchObject({ original: line, quantity: 1, unit: 'cup', ingredient: 'butter', preparation: '', brand: '', doubts: [] })
  expect(Object.fromEntries(read.marks.map((m) => [m.part, line.slice(m.start, m.end)]))).toEqual({
    quantity: '1',
    unit: 'cup',
    ingredient: 'butter',
  })
})

test('an emoji stays in a section name, and is no reason to see a brand', () => {
  expect(parseLine('🧁 For the frosting:')).toMatchObject({ kind: 'section', ingredient: '🧁 For the frosting' })
  expect(parseLine('🧂 Flaky sea salt').brand).toBe('')
})

test('long junk does not freeze the page', () => {
  const started = performance.now()
  for (const junk of [', 1 c', '(1 c) ', ' ', '1 ', 'a ', '1/', ', ', '(', 'chopped ', '🧈', '1️⃣ '])
    parseLine(`1 cup ${junk.repeat(5000 / junk.length)}x`)
  parseLine('nuts, figs, dill, mint, sage, oil, salt, rum, tea, ham, egg, jam, lime, corn')
  expect(performance.now() - started).toBeLessThan(3000)
})
