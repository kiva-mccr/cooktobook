// Purpose: checks the suggested swaps and their amounts.
import { expect, test } from 'vitest'
import { makeRecipe, putSwap, readRow, reviseRecipe, typedText, withSwaps } from '../src/engine/recipe.js'
import { suggestSwaps, table } from '../src/engine/swaps.js'

const ideas = (original, rules = {}) =>
  suggestSwaps(readRow({ original }, { measures: 'us', ...rules }), rules).map(({ parts }) => parts.join(', '))

test.each([
  ['2 cups buttermilk', ['2 cups milk, 2 tbsp lemon juice', '2 cups plain yogurt']],
  ['⅓ cup buttermilk, shaken', ['⅓ cup milk, 1 tsp lemon juice', '⅓ cup plain yogurt']],
  ['1 stick butter, softened', ['½ cup margarine']],
  ['113 g unsalted butter', ['½ cup margarine']],
  ['2 large eggs', ['4 egg whites']],
  ['2 cloves garlic, minced', ['¼ tsp garlic powder']],
  ['2 tbsp cornstarch', ['¼ cup all-purpose flour']],
  ['½ cup packed light brown sugar', ['½ cup sugar, 2 tbsp molasses']],
  ['4 oz unsweetened chocolate', ['¾ cup cocoa powder, ¼ cup butter']],
])('%s', (line, expected) => expect(ideas(line)).toEqual(expected))

test.each([
  '1 cup buttermilk pancake mix',
  '2 to 3 cups buttermilk',
  'juice of 1 lemon',
  'butter for the pan',
  'a pinch of allspice',
  '1 cup butter or margarine',
  '3 cloves garlic',
  'buttermilk',
])('nothing is suggested for “%s”', (line) => {
  expect(ideas(line)).toEqual([])
})

test('a drink gets none, and cups of another country are kept', () => {
  expect(ideas('2 tbsp lemon juice', { drink: true })).toEqual([])
  expect(ideas('1 cup buttermilk', { measures: 'metric' })[1]).toBe('1 cup plain yogurt')
})

test('every suggestion can be used: each part is a line that is read and kept', () => {
  for (const [of] of table) {
    for (const by of [1, 1.5, 2, 3]) {
      const text = of.replace(/^\d/, (n) => n * by)
      const book = makeRecipe({ title: 'Test', ingredients: text })
      const [line] = book.ingredients
      const all = suggestSwaps(line)
      if (by === 1) expect(all.length, of).toBeGreaterThan(0)
      for (const { parts, source } of all) {
        expect(source).toBeTruthy()
        const next = putSwap(book, line.id, { text: parts.join('\n') })
        const [swap] = withSwaps(next.ingredients)[0].swaps
        expect(swap.map((row) => row.original)).toEqual(parts)
        // Salt always asks which one it is, and nobody has weighed the spice mixes.
        for (const row of swap) if (row.status === 'flagged') expect(row.reason, row.original).toMatch(/^which salt\?$/)
        expect(reviseRecipe(next, { ...typedText(next), title: 'Other' }).ingredients.map((l) => l.original)).toEqual(
          next.ingredients.map((l) => l.original),
        )
      }
    }
  }
})
