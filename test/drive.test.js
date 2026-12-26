// Purpose: syncs two devices through a stand-in for Google, and looks for ways
// to lose a recipe.
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { beforeEach, expect, test, vi } from 'vitest'
import { all, first, usualName } from '../src/app/books.js'
import { readSheet, writeSheet } from '../src/app/sheet.js'
import { noChoices } from '../src/engine/check.js'
import { checkBook, makeRecipe, reviseRecipe, typedText } from '../src/engine/recipe.js'
import { makeGoogle } from './data/google.js'

let google
beforeEach(() => {
  google = makeGoogle()
  vi.stubGlobal('fetch', google.fetch)
})

// A device: its own database, and its own copy of the app.
async function device() {
  const database = new IDBFactory()
  vi.resetModules()
  const store = await import('../src/app/store.js')
  const drive = await import('../src/app/drive.js')
  const { waiting } = await import('../src/app/merge.js')
  const here = (work) => async (...args) => {
    vi.stubGlobal('indexedDB', database)
    return work(...args)
  }
  await here(store.load)()
  const self = {
    load: here(store.load),
    save: here(store.save),
    sync: here((options) => drive.syncOnce('pass', options)),
    add: (title, more) => self.save({ records: [store.newRecord(makeRecipe({ title, ingredients: '1 cup flour\n2 eggs', steps: 'Mix.', ...more }))] }),
    get: async (title) => (await self.load()).records.find((r) => r.book.recipes[0].title === title),
    edit: async (title, change) => {
      const record = await self.get(title)
      await self.save({ records: [store.changedRecord(record, reviseRecipe(record.book, { ...typedText(record.book), ...change }))] })
    },
    remove: async (title) => self.save({ gone: [(await self.get(title)).key] }),
    titles: async () => (await self.load()).records.map((r) => r.book.recipes[0].title).sort(),
    waiting: async () => {
      const data = await self.load()
      return waiting(data, data.drive.seen)
    },
  }
  return self
}
async function two(...titles) {
  const [laptop, phone] = [await device(), await device()]
  for (const title of titles) await laptop.add(title)
  await laptop.sync()
  await phone.sync()
  return [laptop, phone]
}
const intro = async (d, title) => (await d.get(title)).book.recipes[0].intro
const lines = async (d, title) => (await d.get(title)).book.ingredients.map((l) => l.original)

test('a second device gets everything, exactly as it was', async () => {
  const [laptop, phone] = [await device(), await device()]
  await laptop.add('Pound cake', { ingredients: 'For the cake:\n1/3 cup butter, melted\n2–3 eggs\n1 (14 oz) can milk\n= salt to taste\nFor the top:\n½ cup sugar', yield: '12', intro: '1/2' })
  const cake = await laptop.get('Pound cake')
  cake.book.notes.push({ id: 'n1', recipeId: cake.book.recipes[0].id, on: cake.book.ingredients[1].id, kind: 'tip', text: 'Use\ngood butter 🧈' })
  const choices = { picks: { 'my flour': 'bread flour' }, own: [{ names: ['x (my own weight)'], grams: 130.5, amount: 1, unit: 'cup', liquid: true }] }
  const books = [{ id: first, name: 'Family', changed: '2026-01-01T00:00:00.000Z' }, { id: 'x', name: 'Cocktails', changed: '2026-01-01T00:00:00.000Z' }]
  await laptop.save({ records: [{ ...cake, books: ['x', first] }], choices, books })
  await laptop.sync()
  expect((await phone.sync()).count).toMatchObject({ added: 1 })
  const [a, b] = [await laptop.load(), await phone.load()]
  expect(b.records).toEqual(a.records)
  expect([b.choices, b.books]).toEqual([choices, books])
  expect([await laptop.waiting(), await phone.waiting()]).toEqual([0, 0])
  expect(google.files).toHaveLength(1)
})

test('nothing is written when nothing changed', async () => {
  const [laptop, phone] = await two('Bread', 'Soup')
  google.calls.length = 0
  await laptop.sync()
  await phone.sync()
  await laptop.sync()
  expect(google.calls.filter((call) => call.startsWith('POST'))).toEqual([])
})

test('changes, new recipes and deletions go both ways', async () => {
  const [laptop, phone] = await two('Bread', 'Soup', 'Pie')
  await laptop.edit('Bread', { intro: 'From the laptop' })
  await phone.edit('Soup', { intro: 'From the phone' })
  await phone.add('Tea')
  await phone.remove('Pie')
  expect(await phone.waiting()).toBe(3)
  await phone.sync()
  await laptop.sync()
  await phone.sync()
  for (const d of [laptop, phone]) {
    expect(await d.titles()).toEqual(['Bread', 'Soup', 'Tea'])
    expect([await intro(d, 'Bread'), await intro(d, 'Soup')]).toEqual(['From the laptop', 'From the phone'])
  }
})

test('changed on both: both versions are kept, on both devices, once', async () => {
  const [laptop, phone] = await two('Bread')
  await laptop.edit('Bread', { intro: 'Laptop' })
  await phone.edit('Bread', { intro: 'Phone' })
  await laptop.sync()
  expect((await phone.sync()).count.both).toEqual(['Bread'])
  await laptop.sync()
  await phone.sync()
  for (const d of [laptop, phone]) {
    expect(await d.titles()).toEqual(['Bread', 'Bread (other version)'])
    expect([await intro(d, 'Bread'), await intro(d, 'Bread (other version)')]).toEqual(['Phone', 'Laptop'])
    const book = (await d.load()).records.flatMap((r) => r.book)
    const whole = Object.fromEntries(['recipes', 'ingredients', 'steps', 'notes'].map((list) => [list, book.flatMap((b) => b[list])]))
    expect(checkBook(whole)).toEqual([])
  }
})

test('the same change on both is no clash, and a change wins over a deletion', async () => {
  const [laptop, phone] = await two('Bread', 'Soup', 'Pie', 'Tea')
  for (const d of [laptop, phone]) await d.edit('Bread', { intro: 'Same' })
  await laptop.remove('Soup')
  await phone.edit('Soup', { intro: 'Keep me' })
  await laptop.edit('Pie', { intro: 'Keep me' })
  await phone.remove('Pie')
  for (const d of [laptop, phone, laptop]) expect((await d.sync()).count.both).toEqual([])
  for (const d of [laptop, phone]) expect(await d.titles()).toEqual(['Bread', 'Pie', 'Soup', 'Tea'])
})

test('ticking a book here and editing the text there are both kept', async () => {
  const [laptop, phone] = await two('Bread')
  await laptop.save({ books: [...(await laptop.load()).books, { id: 'x', name: 'Loaves', changed: '2026-02-01T00:00:00.000Z' }], records: [{ ...(await laptop.get('Bread')), books: [first, 'x'], sorted: '2026-02-01T00:00:00.000Z' }] })
  await phone.edit('Bread', { intro: 'Phone' })
  for (const d of [laptop, phone, laptop]) expect((await d.sync()).count.both).toEqual([])
  for (const d of [laptop, phone]) {
    expect(await d.get('Bread')).toMatchObject({ books: [first, 'x'], book: { recipes: [{ intro: 'Phone' }] } })
    expect((await d.load()).books.map((b) => b.name)).toEqual([usualName, 'Loaves'])
  }
})

test('two recipes with the same name stay two', async () => {
  const [laptop, phone] = await two('Soup')
  await laptop.add('Bread', { intro: 'A' })
  await phone.add('Bread', { intro: 'B' })
  for (const d of [laptop, phone, laptop, phone]) await d.sync()
  for (const d of [laptop, phone]) {
    const breads = (await d.load()).records.filter((r) => r.book.recipes[0].title === 'Bread')
    expect(new Set(breads.map((r) => r.book.recipes[0].id)).size).toBe(2)
    expect(breads.every((r) => r.book.ingredients.length === 2 && !checkBook(r.book).length)).toBe(true)
  }
  google.calls.length = 0
  for (const d of [laptop, phone]) await d.sync()
  expect(google.calls.filter((call) => call.startsWith('POST'))).toEqual([])
})

test('a write that another device wrote over is sent again', async () => {
  const [laptop, phone] = await two('Bread', 'Soup')
  await phone.edit('Soup', { intro: 'Phone' })
  await laptop.edit('Bread', { intro: 'Laptop' })
  await laptop.add('Tea')
  // The laptop syncs whole after the phone has read, and before it writes.
  google.before = async (path, sent) => {
    if (!sent) return
    google.before = null
    await laptop.sync()
  }
  await phone.sync()
  expect(google.tab('Recipes').flat()).not.toContain('Tea')
  for (const d of [laptop, phone]) expect((await d.sync()).count.both).toEqual([])
  for (const d of [laptop, phone]) {
    expect(await d.titles()).toEqual(['Bread', 'Soup', 'Tea'])
    expect([await intro(d, 'Bread'), await intro(d, 'Soup')]).toEqual(['Laptop', 'Phone'])
  }
})

test('what is typed while a sync is busy is not lost', async () => {
  const [laptop, phone] = await two('Bread', 'Soup')
  await phone.edit('Soup', { intro: 'Phone' })
  await phone.sync()
  await laptop.edit('Bread', { intro: 'One' })
  google.after = async () => {
    google.after = null
    await laptop.edit('Bread', { intro: 'Two' })
    await laptop.edit('Soup', { intro: 'Laptop' })
    await laptop.add('Tea')
  }
  await laptop.sync()
  expect([await intro(laptop, 'Bread'), await intro(laptop, 'Soup')]).toEqual(['Two', 'Laptop'])
  expect((await laptop.sync()).count.both).toEqual(['Soup']) // and Bread is no clash
  await phone.sync()
  expect(await phone.titles()).toEqual(['Bread', 'Soup', 'Soup (other version)', 'Tea'])
  expect(await intro(phone, 'Bread')).toBe('Two')
})

test('a sync that breaks off anywhere can simply be done again', async () => {
  const [laptop, phone] = await two('Bread', 'Soup')
  await laptop.edit('Bread', { intro: 'Laptop' })
  await laptop.sync()
  await phone.edit('Bread', { intro: 'Phone' })
  await phone.edit('Soup', { intro: 'Phone' })
  for (const [part, how] of [['about', 'offline'], ['/files', 503], ['batchGet', 429], [':batchUpdate', 'offline']]) {
    google.fail = (path) => path.includes(part) && how
    await expect(phone.sync()).rejects.toThrow('Your changes are safe')
    expect(await phone.titles()).toEqual(['Bread', 'Soup'])
  }
  google.fail = null
  // Written, but the answer never came.
  google.after = () => {
    google.after = null
    throw new TypeError('Failed to fetch')
  }
  await expect(phone.sync()).rejects.toThrow('Your changes are safe')
  for (const d of [phone, laptop, phone]) await d.sync()
  for (const d of [laptop, phone]) expect(await d.titles()).toEqual(['Bread', 'Bread (other version)', 'Soup'])
})

test('edits made in the spreadsheet by hand arrive, and lines are read again', async () => {
  const [laptop, phone] = await two('Bread', 'Soup')
  google.edit('Recipes', ['Bread'], 'intro', 'By hand')
  google.edit('Ingredients', ['1 cup flour', 'bread'], 'original', '2 cups flour')
  const cells = google.tab('Steps')
  cells.push([])
  cells.at(-1)[cells[0].indexOf('recipeId')] = 'bread'
  cells.at(-1)[cells[0].indexOf('text')] = 'Bake.'
  const recipes = google.tab('Recipes')
  recipes.push([])
  recipes.at(-1)[recipes[0].indexOf('title')] = 'Tea'
  await laptop.sync()
  await phone.sync()
  for (const d of [laptop, phone]) {
    expect(await d.titles()).toEqual(['Bread', 'Soup', 'Tea'])
    const { book } = await d.get('Bread')
    expect([book.recipes[0].intro, book.steps.map((s) => s.text)]).toEqual(['By hand', ['Mix.', 'Bake.']])
    expect(book.ingredients[0]).toMatchObject({ original: '2 cups flour', quantity: 2, grams: 240 })
  }
  google.edit('Recipes', ['Bread'], 'measures', 'metric')
  await laptop.sync()
  expect((await laptop.get('Bread')).book.ingredients[0].grams).toBeCloseTo((240 / 236.588) * 250, 0)
})

test('columns people add stay beside their row', async () => {
  const [laptop, phone] = await two('Bread', 'Soup', 'Pie')
  const cells = google.tab('Recipes')
  const at = cells[0].length
  cells[0][at] = 'My stars'
  cells.find((row) => row.includes('Pie'))[at] = 5
  cells.find((row) => row.includes('Soup'))[at + 1] = 'no heading here'
  await phone.remove('Bread')
  await phone.sync()
  await laptop.sync()
  const now = google.tab('Recipes')
  expect(now.find((row) => row.includes('Pie'))[at]).toBe(5)
  expect(now.find((row) => row.includes('Soup'))[at + 1]).toBe('no heading here')
  expect(now.filter((row) => row.some((cell) => cell !== ''))).toHaveLength(3)
})

test('damage in the spreadsheet stops the sync in plain words, or this device’s recipe is kept', async () => {
  const [laptop, phone] = await two('Bread', 'Soup')
  const good = structuredClone(google.files[0].tabs)
  const breaks = async (change, words) => {
    google.files[0].tabs = structuredClone(good)
    change(Object.fromEntries(google.files[0].tabs.map((t) => [t.title, t.cells])), google.files[0])
    await expect(laptop.sync()).rejects.toThrow(words)
    expect(await laptop.titles()).toEqual(['Bread', 'Soup'])
  }
  await breaks((_, file) => file.tabs.splice(2, 1), 'The tab “Steps” is missing')
  await breaks((tabs) => (tabs.Ingredients[0][tabs.Ingredients[0].indexOf('section')] = 'part'), 'The heading “section” is missing')
  await breaks((tabs) => tabs.Settings.splice(0), '“Settings” tab')
  await breaks((tabs) => (tabs.Settings.find((r) => r[0] === 'format')[1] = 2), 'newer CookToBook')
  await breaks((tabs) => tabs.Recipes.push([...tabs.Recipes[1]]), 'twice')
  await breaks((tabs) => (tabs.Steps[1][tabs.Steps[0].indexOf('recipeId')] = 'bred'), 'lines for “bred”')
  await breaks((tabs) => (tabs.Steps[1][tabs.Steps[0].indexOf('recipeId')] = ''), 'does not say which recipe')

  google.files[0].tabs = structuredClone(good)
  google.edit('Ingredients', ['1 cup flour', 'bread'], 'grams', 'lots')
  expect((await laptop.sync()).count.unread).toBe(1)
  expect((await laptop.get('Bread')).book.ingredients[0].grams).toBe(120)
  expect((await phone.sync()).count.unread).toBe(0) // It was mended.

  google.edit('Ingredients', ['1 cup flour', 'bread'], 'grams', 'lots')
  await expect((await device()).sync()).rejects.toThrow('“Bread” cannot be read')
})

test('asks before many recipes go, and an emptied spreadsheet is filled again', async () => {
  const names = ['A', 'B', 'C', 'D', 'E', 'F']
  const [laptop, phone] = await two(...names)
  const wipe = (tab) => google.tab(tab).splice(1)
  for (const tab of ['Recipes', 'Ingredients', 'Steps']) wipe(tab)
  expect(await laptop.sync()).toEqual({ many: 6 })
  expect(await laptop.titles()).toEqual(names)
  await laptop.sync({ missing: 'keep' })
  await phone.sync()
  for (const d of [laptop, phone]) expect(await d.titles()).toEqual(names)
  expect(await lines(phone, 'A')).toEqual(['1 cup flour', '2 eggs'])

  wipe('Ingredients')
  expect(await laptop.sync()).toEqual({ many: 6 })
  await laptop.sync({ missing: 'keep' })
  expect(await lines(laptop, 'A')).toEqual(['1 cup flour', '2 eggs'])

  for (const { cells } of google.files[0].tabs) cells.splice(0)
  await laptop.sync()
  await phone.sync()
  for (const d of [laptop, phone]) expect(await d.titles()).toEqual(names)

  wipe('Recipes')
  await laptop.sync({ missing: 'take' })
  expect(await laptop.titles()).toEqual([])
})

test('a spreadsheet put in the bin is made anew, and nothing is lost', async () => {
  const [laptop, phone] = await two('Bread', 'Soup')
  google.files[0].trashed = true
  await laptop.sync()
  await phone.sync()
  expect(google.files).toHaveLength(2)
  for (const d of [laptop, phone]) expect(await d.titles()).toEqual(['Bread', 'Soup'])
})

test('a new file that Google does not list yet is not made twice', async () => {
  const laptop = await device()
  await laptop.add('Bread')
  await laptop.sync()
  google.files[0].unlisted = true
  await laptop.sync()
  expect(google.files).toHaveLength(1)
})

test('at a first meeting the latest of the same recipe wins, and the rest is added', async () => {
  const [laptop, phone] = [await device(), await device()]
  await laptop.add('Bread')
  await laptop.add('Soup')
  const copy = (await laptop.load()).records
  await phone.save({ records: copy.filter((r) => r.book.recipes[0].title === 'Bread') })
  await phone.add('Tea')
  await new Promise((done) => setTimeout(done, 5))
  await phone.edit('Bread', { intro: 'Newer' })
  await laptop.sync()
  expect((await phone.sync()).count.both).toEqual([])
  await laptop.sync()
  for (const d of [laptop, phone]) {
    expect(await d.titles()).toEqual(['Bread', 'Soup', 'Tea'])
    expect(await intro(d, 'Bread')).toBe('Newer')
  }
})

test('another Google account is refused', async () => {
  const [laptop] = await two('Bread')
  google.account = 'other@example.com'
  await expect(laptop.sync()).rejects.toThrow('connected to cook@example.com')
  expect(google.files).toHaveLength(1)
})

test('a large book and its printed binder fit in the cells', async () => {
  const { wholeBinder } = await import('../src/app/binder.js')
  const laptop = await device()
  for (let i = 0; i < 80; i++) await laptop.add(`Recipe ${i}`, { ingredients: '1 cup flour\n'.repeat(20), steps: 'Stir it well, and then some more. 🍞\n'.repeat(12) })
  const look = { style: 'editorial', paper: 'a4', notes: [] }
  const binder = { now: wholeBinder((await laptop.load()).records, look), made: null, changed: '2026-03-01T00:00:00.000Z' }
  await laptop.save({ binders: { [first]: binder, [all.id]: binder } })
  await laptop.sync()
  const phone = await device()
  await phone.sync()
  expect((await phone.load()).binders).toEqual({ [first]: binder, [all.id]: binder })
  expect(google.files[0].tabs.find((t) => t.title === 'Ingredients').rowCount).toBeGreaterThan(1600)
}, 30000)

test('a newer app’s extra column survives a sync by this one', () => {
  const record = { key: 'k', changed: '2026-01-01T00:00:00.000Z', books: [first], book: makeRecipe({ title: 'Negroni', ingredients: '1 oz gin' }) }
  const nothing = Object.fromEntries(['Recipes', 'Ingredients', 'Steps', 'Notes', 'Books', 'Settings'].map((name) => [name, []]))
  const tabs = writeSheet({ records: [record], choices: noChoices, books: [], binders: {} }, readSheet(nothing))
  tabs.Ingredients[0].push('brand')
  tabs.Ingredients[1].push('Tanqueray')
  const sheet = readSheet(tabs)
  expect(sheet.records).toEqual([record])
  expect(writeSheet(sheet, sheet)).toEqual(tabs)
})
