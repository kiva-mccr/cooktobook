// Purpose: checks what the book prints, before any typesetting.
import { expect, test } from 'vitest'
import { bookPages, withFractions } from '../src/book/pages.js'
import { sampleBook } from './data/sample-book.js'

const printed = (line, more = {}) => {
  const { chapters } = bookPages(sampleBook([{ title: 'Test', ingredients: line, ...more }]))
  const { before, grams, after } = chapters[0].recipes[0].ingredients[0]
  return [before, grams, after]
}

test.each([
  ['1/2 cup butter, melted', '½ cup', '113 g', ' butter, melted'],
  ['1 cup plus 2 tbsp milk', '1 cup plus 2 tbsp', '275 g', ' milk'],
  ['2-3 tbsp olive oil', '2-3 tbsp', '27–41 g', ' olive oil'],
  ['1 tsp. vanilla extract', '1 tsp.', '4.2 g', ' vanilla extract'],
  ['1 cup (8 oz) cream cheese', '1 cup (8 oz)', '227 g', ' cream cheese'],
  ['1 cup (120 g) flour', '1 cup (120 g) flour', null, ''],
  ['1/2 tsp salt', '½ tsp salt', null, ''],
  ['120 g flour', '120 g flour', null, ''],
  ['3 very ripe bananas', '3 very ripe bananas', null, ''],
])('%s', (line, ...parts) => expect(printed(line)).toEqual(parts))

test.each([
  ['1 1/2 cups', '1½ cups'],
  ['1-1/2 cups', '1½ cups'],
  ['1/3 to 2/3 cup', '⅓ to ⅔ cup'],
  ['12/25/2026, 24/7 and 1/16', '12/25/2026, 24/7 and 1/16'],
  ['1/2-inch pieces', '½-inch pieces'],
])('fractions in "%s"', (typed, result) => expect(withFractions(typed)).toBe(result))

test('chapters keep their order, recipes run A to Z, and uncategorised ones come last', () => {
  const { chapters } = bookPages(sampleBook([{ title: 'Zucchini' }, { title: 'Soup b', category: 'Soups' }, { title: 'Flan', category: 'Desserts' }, { title: 'soup A', category: 'Soups' }]))
  expect(chapters.map((c) => [c.name, ...c.recipes.map((r) => r.title)])).toEqual([['Soups', 'soup A', 'Soup b'], ['Desserts', 'Flan'], ['Other recipes', 'Zucchini']])
})

test('the index uses the words of the recipes', () => {
  const { index } = bookPages(sampleBook())
  expect(index.find((i) => i.name === 'Active dry yeast').recipes).toEqual(['overnight-cinnamon-rolls'])
  expect(index.find((i) => i.name === 'Eggs').recipes).toHaveLength(4)
  expect(index.map((i) => i.name)).not.toContain('Instant yeast')
})

test('only the chosen kinds of note are printed', () => {
  const kinds = (notes) => bookPages(sampleBook(), { notes }).chapters.flatMap((c) => c.recipes.flatMap((r) => r.notes.map((n) => n.kind)))
  expect(new Set(kinds(['tip']))).toEqual(new Set(['tip']))
  expect(kinds([])).toEqual([])
})

test('wrong settings and empty books are refused in plain words', () => {
  expect(() => bookPages(sampleBook(), { paper: 'a5' })).toThrow(/paper/)
  expect(() => bookPages(sampleBook([]))).toThrow('no recipes')
})

test('the measuring page names the cup the recipes use', () => {
  const page = (measures) => JSON.stringify(bookPages(sampleBook([{ title: 'Test', measures }])).measuring)
  expect(page('us')).toContain('237\u00a0mL')
  expect(page('australian')).toContain('20\u00a0mL')
  expect(page('australian')).not.toContain('120\u00a0g')
})
