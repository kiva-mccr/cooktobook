// Purpose: checks what can be used instead of an ingredient, and links to other
// recipes: reading, editing, printing, sharing and syncing them.
import { expect, test } from 'vitest'
import { makeCopy, readCopy } from '../src/app/backup.js'
import { binderChanges, wholeBinder } from '../src/app/binder.js'
import { findLinks, linkedFrom } from '../src/app/links.js'
import { pack, unpack } from '../src/app/share.js'
import { readSheet, writeSheet } from '../src/app/sheet.js'
import { wholeBook } from '../src/app/store.js'
import { bookPages } from '../src/book/pages.js'
import { noChoices } from '../src/engine/check.js'
import { checkBook, makeRecipe, putSwap, reviseRecipe, typedText, withSwaps } from '../src/engine/recipe.js'
import { formatGrams } from '../src/engine/weigh.js'

const pancakes = '2 cups buttermilk\nor 2 cups milk + 2 tbsp lemon juice\nor make Quick buttermilk\n2 large eggs'
const recipe = (title, ingredients = '', more = {}) => makeRecipe({ title, ingredients, ...more })
const record = (key, ...typed) => ({ key, changed: '2026-12-26T00:00:00.000Z', books: ['first'], book: recipe(...typed) })
const two = () =>
  findLinks([
    record('p', 'Pancakes', pancakes, { category: 'Breakfast' }),
    record('b', 'Quick buttermilk', '1 cup milk', { category: 'Basics' }),
  ])
const said = (book) =>
  withSwaps(book.ingredients).map(({ line, swaps }) => [
    line.original,
    ...swaps.map((swap) => swap.map((row) => `${row.swap} ${row.original}`).join(' ')),
  ])

test('lines that start with “or” belong to the line above', () => {
  const book = recipe('Pancakes', pancakes)
  expect(said(book)).toEqual([['2 cups buttermilk', 'or 2 cups milk and 2 tbsp lemon juice', 'make Quick buttermilk'], ['2 large eggs']])
  expect(book.ingredients.map((l) => l.grams && formatGrams(l.grams))).toEqual(['490 g', '488 g', '31 g', null, null])
  expect(checkBook(book)).toEqual([])
  expect(typedText(book).ingredients).toBe(pancakes)
})

test.each([
  ['or 1 cup plus 2 tbsp milk', ['or 1 cup plus 2 tbsp milk']],
  ['or 1 cup plus 2 tbsp milk and 1 tsp vinegar', ['or 1 cup plus 2 tbsp milk and 1 tsp vinegar']],
  ['OR margarine', ['or margarine']],
  ['or make your own', ['or make your own']],
  ['or make: Ghee', ['make Ghee']],
  ['orange zest', null],
])('“%s” under an ingredient', (typed, swaps) => {
  const lines = said(recipe('Test', `1 cup butter\n${typed}`))
  expect(lines).toEqual(swaps ? [['1 cup butter', ...swaps]] : [['1 cup butter'], [typed]])
})

test('without a line above it in its section, “or” is only a word', () => {
  expect(said(recipe('Test', 'or 1 cup milk\nFor the top:\nor 1 cup cream'))).toEqual([['or 1 cup milk'], ['or 1 cup cream']])
})

test('a choice gets a weight when both weigh the same', () => {
  const grams = (line) => recipe('Test', line).ingredients[0].grams
  expect(formatGrams(grams('1 cup butter or margarine, softened'))).toBe('226 g')
  expect(formatGrams(grams('1/2 cup milk or buttermilk'))).toBe('122 g')
  for (const line of ['1 cup honey or maple syrup', '1 tsp salt or pepper', '1 cup butter or love', '1 cup milk or cream or butter'])
    expect(grams(line)).toBe(null)
})

test('editing keeps the ids and the links of swaps', () => {
  const [{ book }] = two()
  const next = reviseRecipe(book, { ...typedText(book), ingredients: `1 cup flour\n${pancakes.replace('2 tbsp', '3 tbsp')}` })
  expect(next.ingredients.slice(1).map((l) => l.id)).toEqual(book.ingredients.map((l) => l.id))
  expect(next.ingredients[4]).toMatchObject({ swap: 'make', link: 'b', reason: 'a recipe' })
  expect(formatGrams(next.ingredients[3].grams)).toBe('46 g')
})

test('a line and a swap that read the same are never mixed up', () => {
  const book = recipe('Test', '1 cup cream\nor 1 cup milk\n1 cup milk')
  const next = reviseRecipe(book, { ...typedText(book), ingredients: '1 cup milk\n1 cup cream\nor 1 cup milk' })
  expect(said(next)).toEqual([['1 cup milk'], ['1 cup cream', 'or 1 cup milk']])
  expect(next.ingredients.map((l) => l.id)).toEqual([2, 0, 1].map((i) => book.ingredients[i].id))
})

test('parts of any kind keep their rows when something else is edited', () => {
  const start = recipe('Test', '2 cups buttermilk\n1 egg')
  for (const text of [
    '2 cups milk\njuice of 1 lemon',
    'margarine\n1 pinch salt',
    '- 2 cups milk\n- lemon juice',
    '1/2 cup milk\n.5 tbsp vinegar',
    '1 cup + 2 tbsp milk\nhalf a lemon, juiced',
    'For the glaze:',
  ]) {
    const book = putSwap(start, start.ingredients[0].id, { text })
    const next = reviseRecipe(book, { ...typedText(book), title: 'Other' })
    expect(next.ingredients.map(({ recipeId, ...l }) => l)).toEqual(book.ingredients.map(({ recipeId, ...l }) => l))
    expect(withSwaps(next.ingredients)[0].swaps[0].length).toBe(text.split('\n').length)
  }
})

test('a note on an old “or” line moves to the line above it', () => {
  const now = recipe('Test', '2 cups buttermilk\nor 2 cups milk\n1 egg')
  const [line, swap, egg] = now.ingredients
  const { swap: _, ...plain } = swap
  const old = {
    ...now,
    ingredients: [line, { ...plain, original: 'or 2 cups milk', marks: [] }, egg],
    notes: [{ id: 'n', recipeId: line.recipeId, on: swap.id, kind: 'tip', text: 'Whole milk is best.' }],
  }
  const next = reviseRecipe(old, { ...typedText(old), title: 'Other' })
  expect([next.ingredients.map((l) => l.swap), next.notes[0].on]).toEqual([[undefined, 'or', undefined], line.id])
})

test('putting, changing and removing a swap', () => {
  const book = recipe('Test', '2 cups buttermilk\n1 egg')
  const [milk, egg] = book.ingredients
  const one = putSwap(book, milk.id, { text: '2 cups milk\n2 tbsp lemon juice', make: { title: 'Quick buttermilk', link: 'b' } })
  expect(typedText(one).ingredients).toBe('2 cups buttermilk\nor 2 cups milk + 2 tbsp lemon juice\nor make Quick buttermilk\n1 egg')
  expect(checkBook(one)).toEqual([])
  const [, first, second] = one.ingredients
  // A weight someone chose for a part stays when another part changes.
  one.ingredients[1] = { ...first, grams: 500, match: 'mine' }
  const changed = putSwap(one, milk.id, { text: '2 cups milk\n1 tbsp vinegar', was: first.id })
  expect(changed.ingredients.map((l) => [l.original, l.grams && Math.round(l.grams)])).toEqual([
    ['2 cups buttermilk', 490],
    ['2 cups milk', 500],
    ['1 tbsp vinegar', 15],
    ['Quick buttermilk', null],
    ['1 egg', null],
  ])
  expect(changed.ingredients.some((l) => l.id === second.id)).toBe(false)
  const none = putSwap(putSwap(changed, milk.id, { was: first.id }), milk.id, { was: one.ingredients[3].id })
  expect(none.ingredients.map((l) => [l.id, l.order])).toEqual([
    [milk.id, 1],
    [egg.id, 2],
  ])
})

test('a link is found by title, survives a new title, and falls back to plain text', () => {
  const [p, b] = two()
  const link = ([{ book }]) => (({ original, link }) => [original, link])(book.ingredients[3])
  expect(link([p])).toEqual(['Quick buttermilk', 'b'])
  const renamed = { ...b, book: { ...b.book, recipes: [{ ...b.book.recipes[0], title: 'Soured milk' }] } }
  expect(link(findLinks([p, renamed]))).toEqual(['Soured milk', 'b'])
  expect(link(findLinks([p]))).toEqual(['Quick buttermilk', undefined])
  expect(link(findLinks([p, { ...b, key: 'c' }]))).toEqual(['Quick buttermilk', 'c'])
  const self = record('s', 'Dough', '1 cup flour\nor make Dough')
  expect(findLinks([self])[0].book.ingredients[1].link).toBe(undefined)
})

test('linked recipes are found by way of others, also in a circle', () => {
  const all = findLinks([
    record('a', 'A', '1 egg\nor make B'),
    record('b', 'B', '1 egg\nor make C'),
    record('c', 'C', '1 egg\nor make A'),
    record('d', 'D'),
  ])
  expect(linkedFrom([all[0]], all).map((r) => r.key)).toEqual(['b', 'c'])
  expect(linkedFrom([all[3]], all)).toEqual([])
})

test('without chapters, a linked recipe that joins the binder changes no other sheet', () => {
  const look = { style: 'kitchen-legible', paper: 'us-letter', notes: [] }
  const all = findLinks([record('p', 'Pancakes', pancakes), record('b', 'Quick buttermilk')])
  expect(binderChanges(wholeBinder([all[0]], look), all).print.map((item) => item.title)).toEqual(['Quick buttermilk'])
})

const lines = (records, options) =>
  bookPages(wholeBook(records), options)
    .chapters.flatMap((c) => c.recipes)
    .find((r) => r.title === 'Pancakes').ingredients
test('the printed line has its swaps, and a line without them is as before', () => {
  const [milk, eggs] = lines(two())
  expect(milk.swaps).toEqual([
    {
      lines: [
        { before: '2 cups', grams: '488 g', after: ' milk' },
        { before: '2 tbsp', grams: '31 g', after: ' lemon juice' },
      ],
    },
    { make: 'Quick buttermilk', to: 'quick-buttermilk', chapter: 'Basics' },
  ])
  expect(Object.keys(eggs)).toEqual(['id', 'section', 'before', 'grams', 'after'])
  expect(lines([two()[0]])[0].swaps[1]).toEqual({ make: 'Quick buttermilk' })
  expect(bookPages(wholeBook(two())).index.map((i) => i.name)).toEqual(['Buttermilk', 'Eggs', 'Milk'])
})

test('swaps follow the batch and the units', () => {
  const swap = (options) => lines([two()[0]], options)[0].swaps[0].lines.map((l) => [l.before, l.grams, l.after])
  expect(swap({ batch: 2 })).toEqual([
    ['4 cups', '976 g', ' milk'],
    ['¼ cup', '61 g', ' lemon juice'],
  ])
  expect(swap({ units: { food: 'cups', drink: 'both' } })).toEqual([
    ['2 cups milk', null, ''],
    ['2 tbsp lemon juice', null, ''],
  ])
})

test('a binder sheet changes with its swap, but not with the id of the linked recipe', () => {
  const look = { style: 'kitchen-legible', paper: 'us-letter', notes: [], units: { food: 'both', drink: 'both' } }
  const now = wholeBinder(two(), look)
  const [p, b] = two()
  const changed = (records) => binderChanges(now, records).print.map((item) => item.title)
  expect(changed([p, b])).toEqual([])
  const other = (part) => ({ ...b, book: { ...b.book, recipes: [{ ...b.book.recipes[0], ...part }], ingredients: [], steps: [] } })
  expect(
    changed([
      p,
      {
        ...other({ id: 'other-id' }),
        book: { ...other({ id: 'other-id' }).book, ingredients: b.book.ingredients.map((l) => ({ ...l, recipeId: 'other-id' })) },
      },
    ]),
  ).toEqual([])
  expect(changed([p, { ...b, book: { ...b.book, recipes: [{ ...b.book.recipes[0], category: 'Dairy' }] } }])).toEqual([
    'Pancakes',
    'Quick buttermilk',
  ])
})

test('a backup and a spreadsheet bring swaps back as they were', () => {
  const records = two()
  const state = { records, choices: noChoices, books: [], binders: {} }
  expect(readCopy(makeCopy(state)).records).toEqual(records)
  const empty = { unread: [], devices: {}, damaged: {}, others: [], added: {}, extras: {} }
  const tabs = writeSheet(state, empty)
  const books = readSheet(tabs).records.map((r) => r.book)
  expect(books.map((b) => b.ingredients.map(({ brand, ...l }) => l))).toEqual(
    records.map((r) => r.book.ingredients.map(({ brand, ...l }) => l)),
  )
  // Typed over by hand: read again, and still a swap.
  const at = (name) => tabs.Ingredients[0].indexOf(name)
  const row = (text) => tabs.Ingredients.find((r) => r[at('original')] === text)
  row('2 tbsp lemon juice')[at('original')] = '1 tbsp vinegar'
  row('Quick buttermilk')[at('original')] = 'Slow buttermilk'
  const [p] = readSheet(tabs).records
  expect(typedText(p.book).ingredients).toBe('2 cups buttermilk\nor 2 cups milk + 1 tbsp vinegar\nor make Slow buttermilk\n2 large eggs')
  expect(p.book.ingredients[3].link).toBe(undefined)
  row('Slow buttermilk')[at('original')] = '1 cup milk'
  tabs.Ingredients.find((r) => r[at('swap')] === 'make')[at('swap')] = 'Or '
  expect(readSheet(tabs).records[0].book.ingredients[3]).toMatchObject({ swap: 'or', match: 'milk' })
})

test('a shared recipe has its swaps, and only the title of a linked recipe', async () => {
  const [{ book }] = two()
  const got = await unpack(await pack(book))
  expect(typedText(got).ingredients).toBe(pancakes)
  expect(got.ingredients.some((l) => l.link)).toBe(false)
})
