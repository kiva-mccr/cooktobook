// @vitest-environment jsdom
// Purpose: removes recipes from the list the way a person does.
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../src/app/app.jsx'
import * as store from '../src/app/store.js'
import { makeRecipe } from '../src/engine/recipe.js'

vi.mock('../src/app/store.js', async (original) => {
  const real = await original()
  return { ...real, load: vi.fn(real.load) }
})
const { load, newRecord, save } = store

const user = userEvent.setup()
const press = async (name) => user.click(await screen.findByRole('button', { name }))
const sure = async (name) => {
  const button = await screen.findByRole('button', { name })
  await new Promise((done) => setTimeout(done, 550))
  await user.dblClick(button)
}
const pick = async (name) => user.click(await screen.findByRole('checkbox', { name }))
const make = (title, books) => newRecord(makeRecipe({ title, ingredients: '1 cup milk' }), books)
const open = () => {
  location.hash = ''
  render(<App />)
}
const saved = async () => Object.fromEntries((await load()).records.map((r) => [r.book.recipes[0].title, r.books]).sort())
const search = (value) => fireEvent.input(screen.getByLabelText('Search recipes'), { target: { value } })
const book = (id, name) => ({ id, name, changed: '2026-01-01T00:00:00.000Z' })
const recipes = () => [make('Cider', ['first', 'x']), make('Negroni', ['x']), make('Soup', ['first'])]
const everything = { Cider: ['first', 'x'], Negroni: ['x'], Soup: ['first'] }
const two = () => save({ records: recipes(), books: [book('first', 'Family'), book('x', 'Cocktails')] })

beforeEach(async () => {
  vi.stubGlobal('scrollTo', () => {})
  localStorage.clear()
  await save({ gone: (await load()).records.map((r) => r.key), books: [book('first', 'Family')], binders: { first: null, x: null } })
})
afterEach(() => act(cleanup))

test('taking out of a book keeps the recipe, and can be undone', async () => {
  await two()
  open()
  await press('Select')
  await pick(/Cider/)
  await pick('Soup')
  await screen.findByText('2 selected')
  await press('Take out of Family')
  await screen.findByText(/Took 2 recipes out of Family\. Still under All recipes\./)
  expect(await saved()).toEqual({ Cider: ['x'], Negroni: ['x'], Soup: [] })
  await press('Undo')
  await screen.findByRole('link', { name: 'Soup' })
  expect(Object.fromEntries(Object.entries(await saved()).map(([k, v]) => [k, v.sort()]))).toEqual(everything)
})

test('deleting asks first, names the other book, and can be undone', async () => {
  await two()
  open()
  await press('Select')
  await pick(/Cider/)
  await press('Delete from every book')
  await screen.findByText(/It is also in Cocktails, and will be gone from there too/)
  expect(document.activeElement.textContent).toBe('Keep it')
  await press('Keep it')
  expect(await saved()).toEqual(everything)
  await press('Delete from every book')
  await press('Delete it') // Too quick: a second tap on the same spot.
  expect(await saved()).toEqual(everything)
  await sure('Delete it')
  await screen.findByText(/Deleted “Cider”/)
  expect(await saved()).toEqual({ Negroni: ['x'], Soup: ['first'] })
  await press('Undo')
  await waitFor(async () => expect(await saved()).toEqual(everything))
})

test('selecting something else takes the question away', async () => {
  await two()
  open()
  await press('Select')
  await pick('Soup')
  await press('Delete from every book')
  await pick(/Cider/)
  expect(screen.queryByRole('button', { name: /^Delete (it|2)/ })).toBe(null)
  await pick(/Cider/)
  expect(screen.queryByRole('button', { name: 'Delete it' })).toBe(null)
  expect(await saved()).toEqual(everything)
})

test('"Select all" takes only what the search shows, and says what it hides', async () => {
  await save({ records: recipes().map((r) => ({ ...r, books: ['first'] })) })
  open()
  await press('Select')
  search('cider')
  await press('Select all')
  await screen.findByText('1 selected')
  search('soup')
  await screen.findByText(/Your search hides 1 of them/)
  await press('Select all')
  search('')
  await screen.findByText('2 selected')
  await press('Delete')
  await sure('Delete 2 recipes')
  await screen.findByText(/Deleted 2 recipes/)
  expect(await saved()).toEqual({ Negroni: ['first'] })
})

test('with one book, or under All recipes, there is nothing to take out of', async () => {
  await save({ records: [make('Loaf', ['first'])] })
  open()
  await press('Select')
  expect(screen.queryByRole('button', { name: /Take out/ })).toBe(null)
  await act(cleanup)
  await two()
  localStorage.setItem('open book', 'all')
  open()
  await press('Select')
  expect(screen.queryByRole('button', { name: /Take out/ })).toBe(null)
  await press('Select all')
  await press('Delete from every book')
  await sure(/^Delete \d recipes/)
  await waitFor(async () => expect(await saved()).toEqual({}))
})

test('a recipe deleted in another tab leaves the selection', async () => {
  await two()
  open()
  await press('Select')
  await pick(/Cider/)
  await pick('Soup')
  await save({ gone: [(await load()).records.find((r) => r.book.recipes[0].title === 'Soup').key] })
  const other = new BroadcastChannel('cooktobook')
  other.postMessage('saved')
  await screen.findByText('1 selected')
  other.close()
})

test('Undo brings back unsaved typing, and leaves newer recipes alone', async () => {
  await two()
  const { records } = await load()
  const find = (title) => records.find((r) => r.book.recipes[0].title === title)
  const typed = JSON.stringify({ text: { title: 'Better soup' }, books: ['first'] })
  localStorage.setItem(`typing ${find('Soup').key}`, typed)
  open()
  await press('Select')
  await pick(/Cider/)
  await pick('Soup')
  await press('Delete from every book')
  await sure('Delete 2 recipes')
  await screen.findByText(/Deleted 2 recipes/)
  // Meanwhile, in another tab: Cider is saved again, and there is a new Soup.
  await save({ records: [{ ...find('Cider'), changed: 'newer' }, make('Soup', ['x'])] })
  await press('Undo')
  await screen.findByText('Put back.')
  const now = (await load()).records
  expect(now.find((r) => r.key === find('Cider').key).changed).toBe('newer')
  expect(now.map((r) => r.book.recipes[0].id).sort()).toEqual(['cider', 'negroni', 'soup', 'soup-2'])
  expect(localStorage.getItem(`typing ${find('Soup').key}`)).toBe(typed)
})

test('closing the app right after a delete is no error, and the delete is kept', async () => {
  const errors = []
  const note = (error) => errors.push(error.message)
  process.on('unhandledRejection', note)
  await two()
  open()
  await press('Select')
  await pick(/Cider/)
  await press('Delete from every book')
  await screen.findByRole('button', { name: 'Delete it' })
  await new Promise((done) => setTimeout(done, 550))
  fireEvent.click(screen.getByRole('button', { name: 'Delete it' }))
  cleanup()
  await waitFor(async () => expect(await saved()).toEqual({ Negroni: ['x'], Soup: ['first'] }))
  await new Promise((done) => setTimeout(done, 100))
  process.off('unhandledRejection', note)
  expect(errors).toEqual([])
})

test('a double tap never deletes what another tab saved in between', async () => {
  await two()
  const cider = (await load()).records.find((r) => r.book.recipes[0].title === 'Cider')
  open()
  await press('Select')
  await pick(/Cider/)
  await press('Delete from every book')
  // The other tab saves Cider again as soon as it is gone.
  const real = load.getMockImplementation()
  let again = false
  load.mockImplementation(async () => {
    const found = await real()
    if (!again && !found.records.some((r) => r.key === cider.key)) {
      again = true
      await save({ records: [{ ...cider, changed: 'newer' }] })
    }
    return found
  })
  await sure('Delete it')
  await waitFor(() => expect(again).toBe(true))
  await new Promise((done) => setTimeout(done, 100))
  load.mockImplementation(real)
  expect((await load()).records.find((r) => r.key === cider.key)?.changed).toBe('newer')
})
