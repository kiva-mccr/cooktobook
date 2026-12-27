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
  ['honey (1/2 c)', 'honey (½ c)', '170 g', ''],
  ['1 cup (120 g) flour', '1 cup (120 g) flour', null, ''],
  ['2 cups flour, sifted (250 g)', '2 cups flour, sifted (250 g)', null, ''],
  ['8 oz cream cheese (225 g)', '8 oz cream cheese (225 g)', null, ''],
  ['1 (400 g) can chickpeas', '1 (400 g) can chickpeas', null, ''],
  ['2 (400 g) cans chickpeas', '2 (400 g) cans', '800 g', ' chickpeas'],
  ['1 cup/240 ml milk', '1 cup/240 ml', '244 g', ' milk'],
  ['1/2 cup/1 stick butter', '½ cup/1 stick', '113 g', ' butter'],
  ['1/2 tsp salt', '½ tsp salt', null, ''],
  ['120 g flour', '120 g flour', null, ''],
  ['3 very ripe bananas', '3 very ripe bananas', null, ''],
])('%s', (line, ...parts) => expect(printed(line)).toEqual(parts))

test.each([
  ['1 1/2 cups', '1½ cups'],
  ['1-1/2 cups', '1½ cups'],
  ['1/3 to 2/3 cup', '⅓ to ⅔ cup'],
  ['12/25/2026, 24/7 and 1/16', '12/25/2026, 24/7 and 1/16'],
  ['Serves 12\n1/2 batch serves 6', 'Serves 12\n½ batch serves 6'],
  ['In 2024 1/2 the sugar', 'In 2024 ½ the sugar'],
  ['12 1/4-inch-thick slices', '12 ¼-inch-thick slices'],
  ['2 1/4 oz packages', '2 ¼ oz packages'],
  ['1-1/2-inch pieces', '1½-inch pieces'],
  ['1/2-inch pieces', '½-inch pieces'],
])('fractions in "%s"', (typed, result) => expect(withFractions(typed)).toBe(result))

test('chapters keep their order, recipes run A to Z, and uncategorised ones come last', () => {
  const { chapters } = bookPages(
    sampleBook([
      { title: 'Zucchini' },
      { title: 'Soup b', category: 'Soups' },
      { title: 'Flan', category: 'Desserts' },
      { title: 'soup A', category: 'Soups' },
    ]),
  )
  expect(chapters.map((c) => [c.name, ...c.recipes.map((r) => r.title)])).toEqual([
    ['Soups', 'soup A', 'Soup b'],
    ['Desserts', 'Flan'],
    ['Other recipes', 'Zucchini'],
  ])
})

test('uncategorised recipes join a chapter already called Other recipes', () => {
  const { chapters } = bookPages(sampleBook([{ title: 'A', category: 'Other recipes' }, { title: 'B' }, { title: 'C', category: 'Soups' }]))
  expect(chapters.map((c) => c.name)).toEqual(['Soups', 'Other recipes'])
})

test('recipes without any chapter get no section pages, and keep their contents', () => {
  const { chapters, contents } = bookPages(sampleBook([{ title: 'A' }, { title: 'B' }]), { binding: 'binder', sections: 'list' })
  expect([chapters.map((c) => c.opener), contents.length]).toEqual([[null], 1])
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

test('a batch is one recipe, with its own yield and a note', () => {
  const cookies = sampleBook([{ title: 'Cookies', yield: 'About 24', ingredients: '1/8 tsp nutmeg\n1 cup flour' }])
  const { settings, chapters } = bookPages(cookies, { batch: 0.5 })
  const [recipe] = chapters[0].recipes
  expect(settings).toMatchObject({ whole: false, batch: { name: 'Half batch' } })
  expect(recipe.facts).toEqual([['Makes', '½ × about 24']])
  expect(recipe.ingredients.map((i) => [i.before, i.grams, i.flag])).toEqual([
    ['½ × ⅛ tsp', '0.1 g', 'Too small for a measuring spoon.'],
    ['½ cup', '60 g', ''],
  ])
  expect(cookies.ingredients[1].quantity).toBe(1)
  // A book has no trace of batches, or every sheet in a binder would count as changed.
  expect(Object.keys(bookPages(cookies).chapters[0].recipes[0].ingredients[0])).toEqual(['id', 'section', 'before', 'grams', 'after'])
  expect(bookPages(cookies, { batch: 1 }).settings).toMatchObject({ whole: false, batch: null })
  expect(() => bookPages(sampleBook(), { batch: 2 })).toThrow('one recipe')
})
