// Purpose: checks that typed text becomes valid rows, and that broken rows are
// caught.
import { expect, test } from 'vitest'
import { checkBook, makeRecipe } from '../src/engine/recipe.js'

const banana = () =>
  makeRecipe({
    title: 'Banana Bread',
    category: 'Cakes',
    ingredients: `
      1½ cups all-purpose flour, sifted
      3 very ripe bananas
      For the topping:
      ½ cup chopped walnuts`,
    steps: 'Heat the oven.\nMix and bake.',
  })

test('typed text becomes rows', () => {
  const { recipes, ingredients, steps } = banana()
  expect(recipes[0]).toMatchObject({ id: 'banana-bread', measures: 'us' })
  expect(
    ingredients.map(({ order, section, original, match, grams, status }) => [
      order,
      section,
      original,
      match,
      grams && Math.round(grams),
      status,
    ]),
  ).toEqual([
    [1, '', '1½ cups all-purpose flour, sifted', 'all-purpose flour', 180, 'weighed'],
    [2, '', '3 very ripe bananas', null, null, 'skipped'],
    [3, 'For the topping', '½ cup chopped walnuts', 'walnuts, chopped', 57, 'weighed'],
  ])
  expect(steps.map((s) => [s.order, s.text])).toEqual([
    [1, 'Heat the oven.'],
    [2, 'Mix and bake.'],
  ])
})

test('a good book has no problems, also after saving and loading', () => {
  const book = banana()
  book.notes.push({ id: 'n1', recipeId: 'banana-bread', on: book.steps[0].id, kind: 'tip', text: 'Use the middle rack.' })
  expect(checkBook(book)).toEqual([])
  expect(checkBook(JSON.parse(JSON.stringify(book)))).toEqual([])
})

test('a recipe saved with overlapping marks can still be opened, and new ones have none', () => {
  const book = makeRecipe({ title: 'Quiche', ingredients: '8 ounces Gruyère, about 2 loosely packed cups' })
  const [line] = book.ingredients
  expect(line.marks.every((m, i) => !i || m.start >= line.marks[i - 1].end)).toBe(true)
  line.marks.splice(3, 0, { part: 'preparation', start: 26, end: 40 })
  line.marks.sort((a, b) => a.start - b.start)
  expect(checkBook(book)).toEqual([])
})

test.each([
  [
    'an unknown note kind',
    (b) => b.notes.push({ id: 'n1', recipeId: 'banana-bread', on: null, kind: 'joke', text: 'Ha' }),
    /notes\.0\.kind/,
  ],
  [
    'a note on a missing line',
    (b) => b.notes.push({ id: 'n1', recipeId: 'banana-bread', on: 'gone', kind: 'tip', text: 'Hi' }),
    /not in its recipe/,
  ],
  ['a step without a recipe', (b) => (b.steps[0].recipeId = 'gone'), /does not exist/],
  ['the same id twice', (b) => (b.steps[1].id = b.steps[0].id), /used twice/],
  ['a missing title', (b) => (b.recipes[0].title = ' '), /recipes\.0\.title/],
  ['marks past the end of the line', (b) => (b.ingredients[1].original = '3'), /do not fit/],
  ['an amount inside the ingredient', (b) => (b.ingredients[1].marks[1].start = 0), /do not fit/],
  ['a weight on a flagged line', (b) => (b.ingredients[0].status = 'flagged'), /but has a weight/],
  ['two lines in the same place', (b) => (b.steps[1].order = 1), /same place/],
  ['a range upside down', (b) => (b.ingredients[0].quantityMax = 1), /upside down/],
  ['text where a number belongs', (b) => (b.ingredients[0].grams = '180'), /ingredients\.0\.grams/],
])('catches %s', (_, spoil, problem) => {
  const book = banana()
  spoil(book)
  expect(checkBook(book).join('\n')).toMatch(problem)
})

test('a second recipe with the same title gets its own id', () => {
  expect(makeRecipe({ title: 'Banana Bread' }, { taken: ['banana-bread'] }).recipes[0].id).toBe('banana-bread-2')
})

test('unknown measures are refused with a clear message', () => {
  expect(() => makeRecipe({ title: 'X', measures: 'imperial' })).toThrow(/Unknown measures/)
})
