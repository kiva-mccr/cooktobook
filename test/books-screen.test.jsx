// @vitest-environment jsdom
// Purpose: keeps several books the way a person does, with a stand-in for the
// typesetter.
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import { openDB } from 'idb'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../src/app/app.jsx'
import { wholeBinder } from '../src/app/binder.js'
import { load, newRecord, save } from '../src/app/store.js'
import { bookPages } from '../src/book/pages.js'
import { makePdf } from '../src/book/background.js'
import { noChoices } from '../src/engine/check.js'
import { makeRecipe } from '../src/engine/recipe.js'

vi.mock('../src/book/background.js', () => ({ makePdf: vi.fn(), makePages: vi.fn() }))

const user = userEvent.setup()
const press = async (name) => user.click(await screen.findByRole('button', { name }))
const follow = async (name) => user.click(await screen.findByRole('link', { name }))
const tick = async (name) => user.click(await screen.findByLabelText(name))
const type = async (label, text) => fireEvent.input(await screen.findByLabelText(label), { target: { value: text } })
const make = (title, books) => newRecord(makeRecipe({ title, ingredients: '1 cup milk' }), books)
const open = (hash = '') => {
  cleanup()
  location.hash = hash
  render(<App />)
}
const titles = () => [...document.querySelectorAll('.chapter a span:first-child')].map((el) => el.textContent)
const shows = (...list) => waitFor(() => expect(titles()).toEqual(list))
const switchTo = async (from, to) => (await press(from), await press(to))
const drinks = { id: 'x', name: 'Cocktails', changed: '2026-01-01T00:00:00.000Z' }
const family = { id: 'first', name: 'Family', changed: '2026-01-01T00:00:00.000Z' }
const two = () =>
  save({ records: [make('Cider', ['first', 'x']), make('Negroni', ['x']), make('Soup', ['first'])], books: [family, drinks] })

beforeEach(async () => {
  vi.stubGlobal('scrollTo', () => {})
  localStorage.clear()
  makePdf.mockReset().mockImplementation(async (book, options) => (bookPages(book, options), new Uint8Array([1])))
  URL.createObjectURL = vi.fn(() => 'blob:book')
  URL.revokeObjectURL = vi.fn()
  await save({
    gone: (await load()).records.map((r) => r.key),
    choices: noChoices,
    wears: {},
    binders: { first: null, x: null, all: null },
  })
  const db = await openDB('cooktobook')
  await db.delete('settings', 'books')
  db.close()
})
afterEach(() => act(cleanup))

test('one book can get a second one, which starts empty', async () => {
  localStorage.setItem('book', JSON.stringify({ title: 'Family' }))
  const { books, ...old } = make('Soup')
  await save({ records: [old] })
  open()
  await press('Family')
  await follow('Start another book')
  await type(/^Name/, 'Cocktails')
  await press('Start this book')
  await screen.findByText(/Nothing in this book yet/)
  await follow('Add a recipe')
  await type(/^Title/, 'Negroni')
  await type(/^Ingredients/, '1 oz gin')
  await press('Next: check the weights')
  await press('Save recipe')
  await screen.findByText('Batch size') // The saved recipe opens by itself.
  await follow('Back to Cocktails')
  await shows('Negroni')
  await switchTo('Cocktails', /^Family 1 recipe$/)
  await shows('Soup')
  await switchTo('Family', /^All recipes 2 recipes$/)
  await shows('Negroni', 'Soup')
  open()
  await screen.findByRole('button', { name: 'All recipes' })
})

test('a recipe can be in two books, and a change shows in both', async () => {
  await two()
  open('#recipe/soup')
  await tick('Cocktails')
  await waitFor(async () => expect((await load()).records.find((r) => r.book.recipes[0].id === 'soup').books).toEqual(['first', 'x']))
  await follow('Edit')
  await press('Edit as text')
  await type(/^Title/, 'Broth')
  await press('Save recipe')
  await screen.findByText('Batch size') // The saved recipe opens by itself.
  await follow('Back to Family')
  await shows('Broth', 'Cider')
  await switchTo('Family', /^Cocktails/)
  await shows('Broth', 'Cider', 'Negroni')
})

test('choosing the recipes of a book, and undoing it', async () => {
  await two()
  open('#choose')
  await tick('Negroni')
  await tick('Soup')
  await press('Save')
  await shows('Cider', 'Negroni')
  await press('Undo')
  await shows('Cider', 'Soup')
})

test('deleting a book keeps its recipes, and it can be put back', async () => {
  await two()
  open()
  await switchTo('Family', /^Cocktails/)
  await press('Cocktails')
  await press('Delete this book')
  await screen.findByRole('button', { name: 'All recipes' })
  await shows('Cider', 'Negroni', 'Soup')
  await press('Undo')
  await screen.findByRole('button', { name: 'Cocktails' })
  await shows('Cider', 'Negroni')
})

test('the only book can be renamed under its name', async () => {
  await save({ records: [make('Soup')] })
  open()
  await press('Our recipes')
  await follow('Rename this book')
  await type(/^Name/, 'Family')
  await press('Save')
  await screen.findByText('This book is now called “Family”.')
  await press('Family')
  await follow('Choose recipes for this book')
  await screen.findByRole('heading', { name: 'Recipes in Family' })
  await follow('Back to Family')
  await screen.findByRole('link', { name: 'Print this book' })
  await follow('Soup')
  await screen.findByText('Batch size')
  expect(screen.queryByRole('link', { name: 'Print this book' })).toBe(null)
})

test('each book has its own name, look and binder', async () => {
  await two()
  open('#book')
  await tick('Editorial')
  await press('Make the PDF')
  await press('They’re in my binder')
  await screen.findByText('Your binder is up to date.')
  localStorage.setItem('book x', JSON.stringify({ style: 'kitchen-legible' }))
  await switchTo('Family', /^Cocktails/)
  await waitFor(() => expect(screen.queryByText(/binder is up to date/)).toBe(null))
  await follow('Print this book')
  expect((await screen.findByLabelText('Kitchen legible')).checked).toBe(true)
  const title = await screen.findByLabelText('Title')
  await user.clear(title)
  await user.type(title, 'Drinks')
  await press('Make the PDF')
  await screen.findByRole('link', { name: 'Download PDF' })
  expect(makePdf.mock.lastCall[1].title).toBe('Drinks')
  expect(makePdf.mock.lastCall[0].recipes.map((r) => r.title)).toEqual(['Cider', 'Negroni'])
  await waitFor(async () => expect((await load()).books.map((b) => b.name)).toEqual(['Family', 'Drinks']))
  const { binders } = await load()
  expect(Object.keys(binders.first.now.sheets)).toHaveLength(2)
})

test('all books print as one, with a shared recipe once', async () => {
  await two()
  localStorage.setItem('open book', 'all')
  open('#book')
  await type('Title', 'Everything')
  await press('Make the PDF')
  await screen.findByRole('link', { name: 'Download PDF' })
  expect(makePdf.mock.lastCall[0].recipes.map((r) => r.title)).toEqual(['Cider', 'Negroni', 'Soup'])
  expect((await load()).books.map((b) => b.name)).toEqual(['Family', 'Cocktails'])
})

test('two quick ticks both count', async () => {
  await two()
  await save({ books: [family, drinks, { ...drinks, id: 'y', name: 'Gifts' }] })
  open('#recipe/soup')
  const [a, b] = [await screen.findByLabelText('Cocktails'), await screen.findByLabelText('Gifts')]
  a.click()
  b.click()
  await waitFor(async () => expect((await load()).records.find((r) => r.book.recipes[0].id === 'soup').books).toEqual(['first', 'x', 'y']))
})

test('a recipe added in another tab stays in the book after choosing', async () => {
  await two()
  open('#choose')
  await tick('Negroni')
  await save({ records: [make('Loaf', ['first'])] })
  await press('Save')
  await shows('Cider', 'Loaf', 'Negroni', 'Soup')
})

test('a new recipe goes in the book where typing began', async () => {
  await two()
  localStorage.setItem('open book', 'x')
  open('#add')
  await type(/^Title/, 'Daiquiri')
  localStorage.setItem('open book', 'first')
  open('#add')
  await press('Next: check the weights')
  await press('Save recipe')
  await screen.findByText(/It is in “Cocktails”/)
  expect((await load()).records.find((r) => r.book.recipes[0].id === 'daiquiri').books).toEqual(['x'])
})

test('the list of books closes with Escape and when the focus leaves it', async () => {
  await two()
  open()
  await press('Family')
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('link', { name: 'Start another book' })).toBe(null)
  expect(document.activeElement.textContent).toBe('Family')
  await press('Family')
  for (let i = 0; i < 8; i++) await user.tab()
  expect(screen.queryByRole('link', { name: 'Start another book' })).toBeTruthy()
  await user.tab()
  await waitFor(() => expect(screen.queryByRole('link', { name: 'Start another book' })).toBe(null))
})

test('without the id of any service, nothing is said about online storage', async () => {
  await two()
  open()
  await screen.findByText(/on this device only/)
  expect(document.body.textContent).not.toMatch(/Google|Dropbox|more places|Sync/)
})

test('a new recipe with the name of a deleted one is printed', async () => {
  const a = make('Bread'),
    b = make('Soup')
  await save({ records: [a, b] })
  open('#book')
  await tick('Choose')
  await tick('Bread')
  await act(() => save({ gone: [a.key] }))
  open('#recipes')
  await shows('Soup')
  await act(() => save({ records: [make('Bread')] }))
  open('#book')
  await press('Make the PDF')
  await screen.findByText('Your book is ready.')
  expect(makePdf.mock.calls.at(-1)[0].recipes.map((r) => r.title)).toEqual(['Bread', 'Soup'])
})

test('a binder keeps its look when another book is changed', async () => {
  const s = make('Soup', ['first']),
    n = make('Negroni', ['x'])
  const now = wholeBinder([s], { style: 'kitchen-legible', paper: 'us-letter', notes: ['story', 'tip', 'warning'] })
  await save({ records: [s, n], books: [family, drinks], binders: { first: { now, made: null, changed: family.changed } } })
  localStorage.setItem('open book', 'x')
  open('#book')
  await tick('Editorial')
  await tick('A4')
  await tick('A bound book')
  localStorage.setItem('open book', 'first')
  open('#recipe/soup')
  await press('Print this recipe')
  await screen.findByText('Your page is ready to print.')
  expect(makePdf.mock.calls.at(-1)[1]).toMatchObject({ style: 'kitchen-legible', paper: 'us-letter' })
  open('#book')
  await screen.findByLabelText('A4')
  expect(screen.getByLabelText('Letter').checked).toBe(true)
  expect(screen.getByLabelText('A binder').checked).toBe(true)
})

test('deleting a book ends selecting', async () => {
  await two()
  localStorage.setItem('open book', 'x')
  open()
  await press('Select')
  await tick(/^Negroni/)
  await press('Cocktails')
  await press('Delete this book')
  await screen.findByText(/Deleted the book/)
  expect(screen.queryByText('1 selected')).toBe(null)
})

test('units chosen for every recipe count in a book without its own', async () => {
  await two()
  localStorage.setItem('open book', 'first')
  open('#book')
  await tick('Weights')
  open('#recipe/soup')
  await tick('Cups and spoons')
  localStorage.setItem('open book', 'x')
  open('#book')
  await press('Make the PDF')
  await screen.findByText('Your book is ready.')
  expect(makePdf.mock.calls.at(-1)[1].units.food).toBe('cups')
})

test('a recipe left out of a binder is named, and that binder is not noted', async () => {
  const [soup, bread] = [make('Soup'), make('Bread')]
  const now = wholeBinder([soup, bread], { style: 'kitchen-legible', paper: 'us-letter', notes: ['tip'] })
  await save({ records: [soup, bread], binders: { first: { now, made: null, changed: family.changed } } })
  open('#book')
  await tick('Choose')
  await tick('Bread')
  open('#book')
  await screen.findByText('Bread is left out. So this is not your whole binder, and is not noted as printed.')
  await tick('All 2')
  await press('Make the PDF')
  await screen.findByRole('button', { name: /in my binder/ })
})
