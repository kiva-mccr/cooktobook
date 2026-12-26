// @vitest-environment jsdom
// Purpose: adds swaps and opens linked recipes the way a person does.
//
// Rules and pitfalls: see app.test.jsx.
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../src/app/app.jsx'
import { load, newRecord, save } from '../src/app/store.js'
import { makePdf } from '../src/book/background.js'
import { noChoices } from '../src/engine/check.js'
import { checkBook, makeRecipe, typedText } from '../src/engine/recipe.js'

vi.mock('../src/book/background.js', () => ({ makePdf: vi.fn(), makePages: vi.fn() }))

const user = userEvent.setup()
const press = async (name) => user.click(await screen.findByRole('button', { name }))
const follow = async (name) => user.click(await screen.findByRole('link', { name }))
const type = async (label, text) => fireEvent.input(await screen.findByLabelText(label), { target: { value: text } })
const add = async (title, ingredients = '', books) => {
  const record = newRecord(makeRecipe({ title, ingredients }), books)
  await save({ records: [record] })
  return record
}
const open = (hash = '') => {
  location.hash = hash
  return render(<App />)
}
const typed = async (title) => typedText((await load()).records.find((r) => r.book.recipes[0].title === title).book).ingredients
const saved = (title, text) => waitFor(async () => expect(await typed(title)).toBe(text))

beforeEach(async () => {
  vi.stubGlobal('scrollTo', () => {})
  URL.createObjectURL = () => 'blob:x'
  URL.revokeObjectURL = () => {}
  makePdf.mockReset().mockResolvedValue(new Uint8Array())
  localStorage.clear()
  await save({ gone: (await load()).records.map((r) => r.key), choices: noChoices, books: [{ id: 'first', name: 'Ours', changed: new Date().toISOString() }], binders: { first: null } })
})
afterEach(async () => {
  await act(cleanup)
  vi.restoreAllMocks()
})

test('a swap is added with the +, changed by tapping it, and removed', async () => {
  await add('Pancakes', '2 cups buttermilk\n2 eggs')
  open('#recipe/pancakes')
  await press('Add a note or swap')
  await press('Add a note or swap to: 2 cups buttermilk')
  await type('Use instead', '2 cups milk\n2 tbsp lemon juice')
  await press('Save swap')
  await saved('Pancakes', '2 cups buttermilk\nor 2 cups milk + 2 tbsp lemon juice\n2 eggs')
  await press('Done adding')
  await press(/^or 2 cups ?488 g milk \+ 2 tbsp ?31 g lemon juice$/)
  await type('Use instead', '2 cups plain yogurt')
  await press('Save swap')
  await saved('Pancakes', '2 cups buttermilk\nor 2 cups plain yogurt\n2 eggs')
  await press(/^or 2 cups ?454 g plain yogurt$/)
  await press('Remove')
  await saved('Pancakes', '2 cups buttermilk\n2 eggs')
  await press('Undo')
  await saved('Pancakes', '2 cups buttermilk\nor 2 cups plain yogurt\n2 eggs')
})

test('a suggested swap is offered only while adding one, and fills in the text', async () => {
  await add('Pancakes', '2 cups buttermilk\n2 cups flour')
  open('#recipe/pancakes')
  await press('Add a note or swap')
  expect(screen.queryByText(/Suggested/)).toBe(null)
  await press('Add a note or swap to: 2 cups buttermilk')
  await press(/2 cups milk, 2 tbsp lemon juice.*King Arthur Baking/)
  expect(screen.getByLabelText('Use instead').value).toBe('2 cups milk\n2 tbsp lemon juice')
  expect(screen.queryByText(/Suggested/)).toBe(null)
  await press('Save swap')
  await saved('Pancakes', '2 cups buttermilk\nor 2 cups milk + 2 tbsp lemon juice\n2 cups flour')
  await press('Add a note or swap to: 2 cups flour')
  await screen.findByLabelText('Use instead')
  expect(screen.queryByText(/Suggested/)).toBe(null)
})

test('a linked recipe opens, and Back returns to where it was opened', async () => {
  await add('Pancakes', '2 cups buttermilk')
  await add('Quick buttermilk', '1 cup milk')
  open('#recipe/pancakes')
  await press('Add a note or swap')
  await press('Add a note or swap to: 2 cups buttermilk')
  await user.selectOptions(await screen.findByLabelText('Or make it with a recipe'), 'Quick buttermilk')
  await press('Save swap')
  await press('Done adding')
  await follow('Quick buttermilk')
  await screen.findByRole('heading', { name: 'Quick buttermilk' })
  await follow('Back to Pancakes')
  await screen.findByRole('heading', { name: 'Pancakes' })
  await follow('Back to Ours')
  await screen.findByRole('link', { name: 'Pancakes' })
})

test('Back goes through every linked recipe, and never round in a circle', async () => {
  await add('Brunch', '1 batch pancakes\nor make Pancakes')
  await add('Pancakes', '2 cups buttermilk\nor make Quick buttermilk')
  await add('Quick buttermilk', '1 cup milk\nor make Pancakes')
  open('#recipe/brunch')
  await follow('Pancakes')
  await follow('Quick buttermilk')
  await follow('Pancakes')
  await follow('Back to Brunch')
  await follow('Pancakes')
  await follow('Quick buttermilk')
  await follow('Back to Pancakes')
  await follow('Back to Brunch')
  await screen.findByRole('heading', { name: 'Brunch' })
})

test('a deleted recipe leaves its name behind', async () => {
  await add('Pancakes', '2 cups buttermilk\nor make Quick buttermilk')
  const { key } = await add('Quick buttermilk')
  open('#recipe/pancakes')
  await screen.findByRole('link', { name: 'Quick buttermilk' })
  await act(cleanup)
  await save({ gone: [key] })
  open('#recipe/pancakes')
  await screen.findByText('make it:')
  expect(screen.queryByRole('link', { name: 'Quick buttermilk' })).toBe(null)
  await press('Add a note or swap')
  await press('Change the link to Quick buttermilk')
  await screen.findByRole('option', { name: 'Quick buttermilk (not in your recipes)' })
})

test('typed “or” lines are checked with the others, and a link has nothing to check', async () => {
  open('#add')
  await type(/^Title/, 'Pancakes')
  await type(/^Ingredients/, '2 cups buttermilk\nor 2 cups milk + 1 tsp salt\nor make Quick buttermilk')
  await press('Next: check the weights')
  await screen.findByText('1 line needs you.')
  await screen.findByText('2 with a weight, 0 left as written.')
  await press('Table')
  await press('Save recipe')
  await screen.findByRole('button', { name: /^or 2 cups ?488 g milk \+ 1 tsp ?6 g salt$/ })
})

test('a swap being typed outlives a reload, and becomes a tip when its line is gone', async () => {
  const record = await add('Pancakes', '2 cups buttermilk')
  open('#recipe/pancakes')
  await press('Add a note or swap')
  await press('Add a note or swap to: 2 cups buttermilk')
  await type('Use instead', '2 cups milk')
  await act(cleanup)
  open('#recipe/pancakes')
  expect((await screen.findByLabelText('Use instead')).value).toBe('2 cups milk')
  await act(cleanup)
  await save({ records: [{ ...record, book: makeRecipe({ title: 'Pancakes', ingredients: '3 eggs' }) }] })
  open('#recipe/pancakes')
  expect((await screen.findByLabelText('Note')).value).toBe('2 cups milk')
})

test('a swap that turns into a note is saved as a plain note', async () => {
  await add('Pancakes', '2 cups buttermilk')
  await add('Quick buttermilk')
  open('#recipe/pancakes')
  await press('Add a note or swap')
  await press('Add a note or swap to: 2 cups buttermilk')
  await user.selectOptions(await screen.findByLabelText('Or make it with a recipe'), 'Quick buttermilk')
  await user.click(await screen.findByRole('radio', { name: 'Tip' }))
  await type('Note', 'Shake it.')
  await press('Save note')
  await waitFor(async () => {
    const { book } = (await load()).records.find((r) => r.book.notes.length)
    expect([book.notes[0].kind, checkBook(book)]).toEqual(['tip', []])
  })
})

test('a swap that is deleted while it is open does not block the page', async () => {
  const record = await add('Pancakes', '2 cups buttermilk\nor 2 cups milk')
  open('#recipe/pancakes')
  await press(/^or 2 cups/)
  await act(cleanup)
  await save({ records: [{ ...record, book: { ...record.book, ingredients: record.book.ingredients.slice(0, 1) } }] })
  open('#recipe/pancakes')
  expect((await screen.findByLabelText('Use instead')).value).toBe('2 cups milk')
  await press('Cancel')
  await press('Add a note or swap')
  await screen.findByRole('button', { name: 'Add a note or swap to: 2 cups buttermilk' })
})

test('a link that is found while the recipe is edited is no change made elsewhere', async () => {
  await add('Pancakes', '2 cups buttermilk\nor make quick buttermilk')
  open('#edit/pancakes')
  await type(/^Title/, 'Thick pancakes')
  await act(cleanup)
  await add('Quick Buttermilk')
  open('#edit/pancakes')
  await press('Save recipe')
  await screen.findByText('Saved on this device.')
  await screen.findByRole('link', { name: 'Quick Buttermilk' })
})

test('a linked recipe from another book is offered, and printed only when ticked', async () => {
  await add('Pancakes', '2 cups buttermilk\nor make Quick buttermilk')
  await add('Quick buttermilk', '1 cup milk\nor make Fresh milk', [])
  await add('Fresh milk', '', [])
  await add('Soup', '', [])
  open('#book')
  const titles = () => makePdf.mock.lastCall[0].recipes.map((r) => r.title)
  await press('Make the PDF')
  await waitFor(() => expect(makePdf).toHaveBeenCalledTimes(1))
  expect(titles()).toEqual(['Pancakes'])
  await user.click(await screen.findByRole('checkbox', { name: /^Also print Fresh milk, Quick buttermilk|^Also print Quick buttermilk, Fresh milk/ }))
  await press('Make the PDF')
  await waitFor(() => expect(makePdf).toHaveBeenCalledTimes(2))
  expect(titles().sort()).toEqual(['Fresh milk', 'Pancakes', 'Quick buttermilk'])
  await press('They’re in my binder')
  // They belong in the binder now, so nothing has to be taken out.
  await screen.findByText(/Your binder is up to date/)
})

test('no offer when every linked recipe is in the book', async () => {
  await add('Pancakes', '2 cups buttermilk\nor make Quick buttermilk')
  await add('Quick buttermilk')
  open('#book')
  await screen.findByRole('button', { name: 'Make the PDF' })
  expect(screen.queryByRole('checkbox', { name: /Also print/ })).toBe(null)
})
