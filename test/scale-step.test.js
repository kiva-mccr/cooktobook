// Purpose: checks the ingredient amounts inside the steps of a bigger or smaller
// batch, and above all which numbers must not change.
import { expect, test } from 'vitest'
import { bookPages } from '../src/book/pages.js'
import { from, to } from '../src/engine/metric.js'
import { makeRecipe, rulesOf } from '../src/engine/recipe.js'
import { scaleStep } from '../src/engine/scale-step.js'
import { sampleBook } from './data/sample-book.js'

const list =
  '2 1/2 cups all-purpose flour\n1 cup dark brown sugar\n3/4 cup butter, softened\n3 eggs\n1 tbsp pure vanilla extract\n1 lb ground beef\n2 onions\n8 oz pasta\nsalt\n1 can (14 oz) tomatoes'
/** The step with its new amounts in [brackets], and what is left. */
const scaled = (text, by = 2, ingredients = list) => {
  const book = makeRecipe({ title: 'Test', ingredients })
  const { parts, left } = scaleStep(text, book.ingredients, by, rulesOf(book.recipes[0]))
  return [parts.map((part) => (part.text ? `[${part.text}]` : part)).join(''), left]
}

test.each([
  ['Add 1 cup of the flour.', 2, 'Add [2 cups] of the flour.'],
  ['Add 1 1/2 cups flour and ½ cup brown sugar.', 2, 'Add [3 cups] flour and [1 cup] brown sugar.'],
  ['Beat the remaining 1/4 cup butter for 3 minutes.', 0.5, 'Beat the remaining [2 tbsp] butter for 3 minutes.'],
  ['Add the 3 eggs, one at a time.', 2, 'Add the [6 eggs], one at a time.'],
  ['Whisk 2 egg yolks.', 0.5, 'Whisk [1 egg yolk].'],
  ['Stir in 1 tsp. vanilla.', 3, 'Stir in [1 tbsp] vanilla.'],
  ['Knead in 1 to 2 tbsp more flour.', 2, 'Knead in [2 tbsp to ¼ cup] more flour.'],
  ['Slice two onions.', 2, 'Slice [4 onions].'],
  ['Use two to three eggs.', 2, 'Use [4 to 6 eggs].'],
  ['Use between 1 and 2 cups flour.', 2, 'Use between [2 cups and 4 cups] flour.'],
  ['Add one and a half cups flour.', 2, 'Add [3 cups] flour.'],
  ['Mix 1/2 cup each flour and sugar.', 2, 'Mix [1 cup] each flour and sugar.'],
  ['Mix the flour; cut in 1/2 cup butter.', 2, 'Mix the flour; cut in [1 cup] butter.'],
  ['Add 2 onions chopped fine.', 2, 'Add [4 onions] chopped fine.'],
  ['Beat an egg.', 2, 'Beat [2 eggs].'],
  ['Add .75 cup sugar.', 2, 'Add [1½ cups] sugar.'],
  ['Toss with 1 tsp salt.', 2, 'Toss with [2 tsp] salt.'],
])('%s for %s batches', (text, by, now) => expect(scaled(text, by)).toEqual([now, []]))

test.each([
  'Bake at 350°F for 25 to 30 minutes in a 9-inch pan.',
  'Bake at 350 for 1 hour.',
  'Butter a 9 x 13 pan and an 8-cup mold.',
  'Bring to a boil in a 4 quart saucepan.',
  'Add the flour 1 cup at a time.',
  'Put 1 tbsp butter on each slice.',
  'Cut each onion into 4 wedges.',
  'Divide into 12 balls.',
  'Add half of the flour, then 2/3 of the sugar.',
  'Bake at 180C.',
  'Warm the milk to 40C.',
  'Scoop the batter by the ¼ cupful.',
  'Drop by the teaspoon, using a teaspoon.',
  'Per serving: 3g fat, 20g protein.',
])('stays, with nothing to say: %s', (text) => expect(scaled(text)).toEqual([text, []]))

test.each([
  ['Spread 2 cups of the batter in the pan.', ['2 cups of the batter']],
  ['Add 1 cup flour mixture.', ['1 cup flour mixture']],
  ['Reserve 1 cup pasta water.', ['1 cup pasta water']],
  ['Boil 2 tbsp water.', ['2 tbsp water']],
  ['Add 4 cups flour.', ['4 cups flour']], // more than the list has
  ['Top each roll with 1 tsp butter, 1 tbsp brown sugar.', ['1 tbsp brown sugar']],
  ['Put 1/4 cup sugar on a tortilla. Repeat.', ['1/4 cup sugar']],
  ['Add 1 cup minus 1 tbsp flour.', ['1 cup minus 1 tbsp flour']],
  ['Add 5 litres water.', ['5 litres water']],
  ['Simmer until reduced to 1 1/2 cups.', ['1 1/2 cups']],
])('stays and is named: %s', (text, left) => expect(scaled(text)).toEqual([text, left]))

test('amounts in other units are held against the list', () => {
  expect(scaled('Boil 2 cups water.', 2, '320 ml water')[1]).toEqual(['2 cups water'])
  expect(scaled('Boil 1 cup water.', 2, '320 ml water')[0]).toBe('Boil [2 cups] water.')
})

test.each([
  ['1 cup peanut butter', 'Grease the pan with 1 tbsp butter.', '1 tbsp butter'],
  ['1 cup sour cream\n8 oz vegan cream cheese', 'Whip 1 cup cream.', '1 cup cream'],
  ['3 cups nonfat dry milk', 'Stir into 1 cup hot milk.', '1 cup hot milk'],
  ['1 tsp garlic salt', 'Add 1/2 tsp salt.', '1/2 tsp salt'],
  ['2 tsp rose water', 'Boil 1 tsp water.', '1 tsp water'],
  ['1 tsp almond extract', 'Add 1/2 cup almonds.', '1/2 cup almonds'],
  ['2 cups tomato sauce', 'Add 1 cup tomatoes.', '1 cup tomatoes'],
  ['1 green bell pepper', 'Add 1/4 tsp pepper.', '1/4 tsp pepper'],
])('with only %j in the list, stays and is named: %s', (ingredients, text, left) =>
  expect(scaled(text, 2, ingredients)).toEqual([text, [left]]),
)

test('the listed food is found beside another with a longer name', () => {
  const both = '1 cup peanut butter\n1/4 cup butter'
  expect(scaled('Beat 1 cup peanut butter and 1/4 cup butter.', 2, both)).toEqual(['Beat [2 cups] peanut butter and [½ cup] butter.', []])
  expect(scaled('Beat 1 cup butter.', 2, both)).toEqual(['Beat 1 cup butter.', ['1 cup butter']])
})

test.each([
  ['1 cup green onions', 'Add 1/2 cup onions.', 'Add [1 cup] onions.'],
  ['2 tbsp sesame oil', 'Heat 1 tbsp oil.', 'Heat [2 tbsp] oil.'],
  ['1 cup evaporated milk', 'Add 1/2 cup milk.', 'Add [1 cup] milk.'],
  ['1 cup powdered sugar', 'Beat in 1/2 cup sugar.', 'Beat in [1 cup] sugar.'],
  ['1/2 cup unsalted butter', 'Melt 1/4 cup butter.', 'Melt [½ cup] butter.'],
  ['4 tbsp soy sauce', 'Add 1 tbsp soy.', 'Add [2 tbsp] soy.'],
  ['2 bell peppers', 'Slice 2 peppers.', 'Slice [4 peppers].'],
  ['1 tsp black pepper', 'Add 1/2 tsp pepper.', 'Add [1 tsp] pepper.'],
])('a short name for %j still scales: %s', (ingredients, text, now) => expect(scaled(text, 2, ingredients)).toEqual([now, []]))

test('garlic cloves and cloves of garlic are the same', () => {
  expect(scaled('Add 4 garlic cloves.', 2, '4 cloves garlic')[0]).toBe('Add [8 garlic cloves].')
  expect(scaled('Add 2 cloves garlic.', 2, '4 garlic cloves')[0]).toBe('Add [4 cloves] garlic.')
})

test('odd text does not freeze the page', () => {
  const start = performance.now()
  for (const text of [`Add 1${' '.repeat(10000)}cup flour`, '1'.repeat(20000), 'one '.repeat(4000), '1 x '.repeat(4000)]) scaled(text)
  expect(performance.now() - start).toBeLessThan(3000)
})

test('a step follows its line: when that is not scaled, neither is the step', () => {
  expect(scaled('Add 1 cup flour.', 2, 'one and a half cups flour')).toEqual(['Add 1 cup flour.', ['1 cup flour']])
})

test('a batch prints new amounts in bold and says what is left. A book does not', () => {
  const book = () =>
    sampleBook([{ title: 'Buns', ingredients: '2 cups flour', steps: 'Add 1 1/2 cups flour.\nBoil 1/2 cup water.\nBake at 350.' }])
  const stepsOf = (options) => bookPages(book(), options).chapters[0].recipes[0].steps.map(({ id, section, ...step }) => step)
  expect(stepsOf({ batch: 2 })).toEqual([
    { text: `Add ${from}3 cups${to} flour.` },
    { text: 'Boil ½ cup water.', flag: '“½ cup water” is as first written.' },
    { text: 'Bake at 350°F.' },
  ])
  const written = [{ text: 'Add 1½ cups flour.' }, { text: 'Boil ½ cup water.' }, { text: 'Bake at 350°F.' }]
  expect(stepsOf({ batch: 1 })).toEqual(written)
  expect(stepsOf({})).toEqual(written)
})
