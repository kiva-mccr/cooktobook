// Purpose: checks saving on the device, the copy file, and putting a copy back.
import 'fake-indexeddb/auto'
import { expect, test } from 'vitest'
import { makeCopy, mergeCopy, readCopy } from '../src/app/backup.js'
import { wholeBinder } from '../src/app/binder.js'
import { all, first, isIn, shelfOf, usualName, withBook } from '../src/app/books.js'
import { changedRecord, load, newRecord, save, wholeBook } from '../src/app/store.js'
import { addOwn, noChoices, pick } from '../src/engine/check.js'
import { checkBook, makeRecipe } from '../src/engine/recipe.js'

const record = (title, more) => newRecord(makeRecipe({ title, ingredients: '1 cup flour', ...more }))
const shelf = [{ id: first, name: usualName, changed: '1970-01-01T00:00:00.000Z' }]
const at = (r, changed) => ({ ...r, changed })
const copyOf = (records, choices = noChoices) => readCopy(makeCopy({ records, choices, books: shelf }))

test('recipes and choices come back as saved, and can be removed', async () => {
  expect(await load()).toEqual({
    records: [],
    choices: noChoices,
    books: shelf,
    styles: [],
    wears: {},
    friends: {},
    shares: {},
    binders: {},
  })
  const [bread, soup] = [record('Bread'), record('Soup')]
  const choices = pick(noChoices, bread.book.ingredients[0], 'bread flour')
  await save({ records: [bread, soup], choices })
  expect((await load()).records).toHaveLength(2)
  await save({ gone: [soup.key] })
  expect(await load()).toMatchObject({ records: [bread], choices })
})

test('a copy opened on an empty device gives everything back', () => {
  const mine = { records: [record('Bread'), record('Soup')], choices: addOwn(noChoices, record('X').book.ingredients[0], 130) }
  const { records, choices, count } = mergeCopy(copyOf(mine.records, mine.choices), { records: [], choices: noChoices, books: shelf })
  expect({ records, choices }).toEqual(mine)
  expect(count).toEqual({ added: 2, updated: 0, kept: 0, unread: 0 })
})

test('of the same recipe, the latest change wins', () => {
  const old = at(record('Bread'), '2026-01-01T00:00:00.000Z')
  const newer = changedRecord(old, { ...old.book, recipes: [{ ...old.book.recipes[0], intro: 'New' }] })
  expect(mergeCopy(copyOf([newer]), { records: [old], choices: noChoices, books: shelf })).toMatchObject({
    records: [newer],
    count: { updated: 1 },
  })
  expect(mergeCopy(copyOf([old]), { records: [newer], choices: noChoices, books: shelf })).toMatchObject({
    records: [],
    count: { kept: 1 },
  })
  expect(mergeCopy(copyOf([old]), { records: [old], choices: noChoices, books: shelf }).count).toEqual({
    added: 0,
    updated: 0,
    kept: 0,
    unread: 0,
  })
})

test('another recipe with the same name is added beside it, once', () => {
  const [mine, theirs] = [record('Bread'), record('Bread', { ingredients: '2 cups flour' })]
  const first = mergeCopy(copyOf([theirs]), { records: [mine], choices: noChoices, books: shelf })
  expect(first.records[0].book.recipes[0].id).toBe('bread-2')
  const both = [mine, ...first.records]
  expect(checkBook(wholeBook(both))).toEqual([])
  expect(mergeCopy(copyOf([theirs]), { records: both, choices: noChoices, books: shelf }).records).toEqual([])
})

test('the choices made here win over those in the copy', () => {
  const [line] = record('X').book.ingredients
  const { choices } = mergeCopy(copyOf([], pick(noChoices, line, 'cake flour')), {
    records: [],
    choices: pick(noChoices, line, 'bread flour'),
    books: shelf,
  })
  expect(choices.picks.flour).toBe('bread flour')
})

test('copies still carry the old name, by which every version of the app knows them', () => {
  expect(JSON.parse(makeCopy({ records: [], choices: noChoices })).app).toBe('CookToBook')
})

test('other files and damaged copies are refused in plain words', () => {
  const good = JSON.parse(makeCopy({ records: [record('Bread')], choices: noChoices }))
  const refuse = (change) => expect(() => readCopy(JSON.stringify(change(structuredClone(good)))))
  expect(() => readCopy('hello')).toThrow('not a Crumbmark backup')
  refuse(() => [1]).toThrow('not a Crumbmark backup')
  refuse(() => null).toThrow('not a Crumbmark backup')
  refuse((c) => ({ ...c, version: 99 })).toThrow('newer Crumbmark')
  refuse((c) => ((c.records[0].book.ingredients[0].grams = 'x'), c)).toThrow('damaged')
  refuse((c) => ((c.records[0].book = null), c)).toThrow('damaged')
  refuse((c) => (delete c.choices, c)).toThrow('damaged')
})

test('one unreadable recipe does not hold back the others', () => {
  const [good, bad] = [record('Bread'), record('Soup')]
  bad.book.ingredients[0].order = 'x'
  const copy = readCopy(makeCopy({ records: [good, bad, good], choices: noChoices }))
  expect(mergeCopy(copy, { records: [], choices: noChoices, books: shelf })).toMatchObject({
    records: [good],
    count: { added: 1, unread: 2 },
  })
})

test('whatever can be typed can be opened again', () => {
  const odd = [
    '2-1 oz squares unsweetened chocolate',
    '8-1 oz slices cheese',
    '4-3 cups flour',
    '12-6 inch tortillas',
    '1 (0 oz) can beans',
    '3 cups flour (0 g)',
    '1/0 cup milk',
    '0 cups flour',
    '-1 cup flour',
    '1,5 cups flour',
    '½½ cup oil',
    '...',
    '()',
    ':',
    '🍞',
    '1 cup 1 cup 1 cup',
    'For the top:',
  ]
  const records = odd.map((line, i) => record(`Odd ${i}`, { ingredients: line }))
  expect(copyOf(records).unread).toBe(0)
})

const look = { style: 'editorial', paper: 'a4', notes: ['tip'] }
const [january, february, march] = ['01', '02', '03'].map((m) => `2026-${m}-01T00:00:00.000Z`)

test('the printed binder goes along, and the latest one wins', () => {
  const records = [record('Bread')]
  const pages = wholeBinder(records, look)
  const [old, newer] = [january, february].map((changed) => ({ now: pages, made: null, changed }))
  const copy = readCopy(makeCopy({ records, choices: noChoices, books: shelf, binders: { first: newer, all: old, gone: old } }))
  const opened = (from, binders) => mergeCopy(from, { records: [], choices: noChoices, books: shelf, binders }).binders
  expect(opened(copy)).toEqual({ first: newer, all: old })
  expect(opened(copy, { first: old, all: old })).toEqual({ first: newer })
  expect(opened(copy, { first: newer, all: newer })).toBe(undefined)
  expect(opened(copyOf(records), { first: old })).toBe(undefined)
  expect(opened(copy, { first: { now: null, made: pages, changed: march } }).first).toEqual(newer)
  const damaged = readCopy(makeCopy({ records, choices: noChoices, books: shelf, binders: { first: { now: 5 }, all: old } }))
  expect([damaged.records.length, opened(damaged)]).toEqual([1, { all: old }])
})

test('a copy from before there were several books still opens', () => {
  const { books, ...bread } = record('Bread')
  const binder = { now: wholeBinder([bread], look), made: null, changed: january }
  const copy = readCopy(JSON.stringify({ app: 'CookToBook', version: 1, records: [bread], choices: noChoices, binder }))
  const merged = mergeCopy(copy, { records: [], choices: noChoices, books: shelf })
  expect(merged).toMatchObject({ records: [bread], binders: { first: binder }, count: { added: 1 } })
  expect(isIn(merged.records[0], first)).toBe(true)
  // The first book was deleted here: the recipe is still under "All recipes".
  const without = mergeCopy(copy, { records: [], choices: noChoices, books: [] })
  expect([without.records.length, without.books, without.binders]).toEqual([1, undefined, undefined])
  expect(shelfOf([], without.records)).toEqual([all])
})

test('books come along with a copy, and a stranger’s first book does not rename yours', () => {
  const book = (id, name, changed) => ({ id, name, changed })
  const theirs = [book(first, 'Jo’s kitchen', march), book('x', 'Cocktails', february)]
  const copy = readCopy(makeCopy({ records: [withBook(record('Negroni'), 'x', true)], choices: noChoices, books: theirs }))
  const opened = (books) => mergeCopy(copy, { records: [], choices: noChoices, books }).books
  expect(opened(shelf)).toEqual(theirs)
  expect(opened([book(first, 'Mine', january), book('x', 'Drinks', january)])).toEqual([book(first, 'Mine', january), theirs[1]])
  expect(opened([book(first, 'Mine', january), book('x', 'Drinks', march)])).toBe(undefined)
})

test('a recipe saved before there were several books is in the first one', async () => {
  const { books, ...old } = record('Bread')
  await save({ records: [old] })
  const loaded = (await load()).records.find((r) => r.key === old.key)
  expect([isIn(loaded, first), isIn(loaded, 'x'), isIn(loaded, all.id)]).toEqual([true, false, true])
  expect(withBook(loaded, 'x', true).books).toEqual([first, 'x'])
  expect(withBook(loaded, first, false)).toMatchObject({ books: [], changed: loaded.changed })
})

test('text and books each have their own date', () => {
  const family = { id: first, name: 'Family', changed: january }
  const [drinks, mine] = ['x', 'mine'].map((id) => ({ id, name: id, changed: january }))
  const old = { ...at(record('Cider'), january), books: [first, 'mine'] }
  const edited = { ...old, changed: february, book: { ...old.book, recipes: [{ ...old.book.recipes[0], intro: 'New' }] } }
  const ticked = { ...old, books: [first, 'x'], sorted: march }
  const opened = (theirs, own) =>
    mergeCopy(readCopy(makeCopy({ records: [theirs], choices: noChoices, books: [family, drinks] })), {
      records: [own],
      choices: noChoices,
      books: [family, mine],
    })
  // Ticking a book elsewhere never brings an older text, nor leaves a book the copy does not know.
  expect(opened(ticked, edited).records).toEqual([{ ...edited, books: [first, 'x', 'mine'], sorted: march }])
  expect(opened({ ...edited, books: [first] }, ticked).records).toEqual([{ ...edited, books: [first, 'x'], sorted: march }])
  expect(opened({ ...edited, books: [first] }, old).records).toEqual([edited])
  expect(opened(old, old).records).toEqual([])
})

test('on an empty device, a copy without the first book does not leave an empty one', () => {
  const books = [{ id: 'x', name: 'Cocktails', changed: january }]
  const negroni = newRecord(record('Negroni').book, ['x'])
  const copy = readCopy(makeCopy({ records: [negroni], choices: noChoices, books }))
  expect(mergeCopy(copy, { records: [], choices: noChoices, books: shelf }).books).toEqual(books)
  expect(mergeCopy(copy, { records: [record('Bread')], choices: noChoices, books: shelf }).books).toEqual([...shelf, ...books])
})

test('damage to the books never holds back a recipe', () => {
  const x = { id: 'x', name: 'Cocktails', changed: january }
  const copy = readCopy(makeCopy({ records: [{ ...record('Bread'), books: null }], choices: noChoices, books: [{ id: 5 }, x] }))
  expect([copy.records.length, copy.books]).toEqual([1, [x]])
})
