// @vitest-environment jsdom
// Purpose: pastes recipes in the way a person does.
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../src/app/app.jsx'
import { load, newRecord, save } from '../src/app/store.js'
import { makeRecipe } from '../src/engine/recipe.js'

const user = userEvent.setup()
const press = async (name) => user.click(await screen.findByRole('button', { name }))
const follow = async (name) => user.click(await screen.findByRole('link', { name }))
const change = async (label, value) => fireEvent.change(await screen.findByLabelText(label), { target: { value } })
const paste = async (text) => {
  await follow('Paste text')
  fireEvent.input(await screen.findByLabelText(/^Your text/), { target: { value: text } })
  await press('Next: check it')
}
const open = () => {
  location.hash = '#add'
  return render(<App />)
}
const titles = async () => (await load()).records.map((r) => r.book.recipes[0].title).sort()
const three =
  'BREADS\n\nSODA BREAD\n4 cups flour\n1 cup milk\n\nStir it all together, then bake it.\n\nCORN BREAD\n1 cup cornmeal\n2 eggs\n\nMix and bake until it is done.\n\nEGG BREAD\n3 cups flour\n3 eggs\n\nMix and bake until it is done.'

beforeEach(async () => {
  vi.stubGlobal('scrollTo', () => {})
  localStorage.clear()
  await save({ gone: (await load()).records.map((r) => r.key) })
})
afterEach(() => act(cleanup))

test('one recipe: correct a line, check the weights, save, with its note', async () => {
  open()
  await paste('Buns\n1 cup flour\nWarm milk\nMix and bake until brown.\nNote: Freeze well.')
  await screen.findByRole('heading', { name: 'Is this right?' })
  await change('What is “Warm milk”?', 'skip')
  await press('Next: check the weights')
  await screen.findByRole('button', { name: 'Save recipe' })
  // Back to the form and forward again: the note is still there.
  await follow('Back to Add a recipe')
  expect((await screen.findByLabelText(/^Title/)).value).toBe('Buns')
  expect(screen.queryByRole('link', { name: 'Paste text' })).toBe(null)
  await press('Next: check the weights')
  await press('Save recipe')
  await screen.findByRole('heading', { name: 'Buns' })
  const [{ book }] = (await load()).records
  expect(book.ingredients.map((l) => [l.original, l.grams])).toEqual([['1 cup flour', 120]])
  expect(book.notes.map((n) => [n.kind, n.text])).toEqual([['story', 'Freeze well.']])
})

test('the note survives closing the app before saving', async () => {
  const { unmount } = open()
  await paste('Buns\n1 cup flour\nMix and bake until brown.\nNote: Freeze well.')
  await press('Next: check the weights')
  await screen.findByRole('button', { name: 'Save recipe' })
  await act(unmount)
  open()
  await press('Next: check the weights')
  await press('Save recipe')
  await screen.findByRole('heading', { name: 'Buns' })
  expect((await load()).records[0].book.notes).toHaveLength(1)
})

test('many: one is known, one is joined, the rest are added, and Undo', async () => {
  await save({ records: [newRecord(makeRecipe({ title: 'Corn bread', ingredients: '1 cup cornmeal' }))] })
  open()
  await paste(three)
  await screen.findByRole('heading', { name: '3 recipes found' })
  await screen.findByText('You already have one with this name')
  await screen.findByRole('button', { name: 'Add 2 recipes' })
  await follow('Look at EGG BREAD')
  await change('What is “EGG BREAD”?', 'step')
  await screen.findByText('Without a title, these lines join the recipe above.')
  await press('Done')
  await screen.findByRole('heading', { name: '2 recipes found' })
  await press('Add 1 recipe')
  await screen.findByText(/^Added 1 recipe\./)
  expect(await titles()).toEqual(['Corn bread', 'SODA BREAD'])
  expect((await load()).records.find((r) => r.book.recipes[0].title === 'SODA BREAD').book.recipes[0].category).toBe('BREADS')
  await press('Undo')
  await screen.findByText(/^Taken out again/)
  expect(await titles()).toEqual(['Corn bread'])
})

test('what was found is still there after closing the app', async () => {
  const { unmount } = open()
  await paste(three)
  await screen.findByRole('heading', { name: '3 recipes found' })
  await act(unmount)
  render(<App />)
  await press('Add 3 recipes')
  await screen.findByText(/^Added 3 recipes\./)
  expect(await titles()).toEqual(['CORN BREAD', 'EGG BREAD', 'SODA BREAD'])
})

test('a recipe without a title gets one in the form, and keeps its note', async () => {
  open()
  await paste('1 cup flour\n2 eggs\nMix and bake until it is brown.\nNote: Freeze well.')
  await screen.findByText('Choose which line is the title.')
  await press('Next: check the weights')
  await screen.findByText('Freeze well.')
  fireEvent.input(await screen.findByLabelText(/^Title/), { target: { value: 'Buns' } })
  await press('Next: check the weights')
  await press('Save recipe')
  await screen.findByRole('heading', { name: 'Buns' })
  expect((await load()).records[0].book.notes).toHaveLength(1)
})

test('a half-typed recipe is never replaced, and what was found waits', async () => {
  open()
  await paste('Buns\n1 cup flour\nMix and bake until brown.')
  await follow('Back to Add a recipe')
  await screen.findByText('1 recipe waiting to be added.')
  fireEvent.input(await screen.findByLabelText('From'), { target: { value: 'Jo' } })
  expect(screen.queryByRole('link', { name: 'Paste text' })).toBe(null)
  await follow('Go on with it')
  await waitFor(() => expect(screen.queryByLabelText('From')).toBe(null)) // The form has a button of the same name.
  await press('Next: check the weights')
  await screen.findByText(/half-typed recipe/)
  expect(JSON.parse(localStorage.getItem('typing new')).text.source).toBe('Jo')
})

test('Undo brings the list back, with corrections and what was not ticked', async () => {
  open()
  await paste(three)
  await user.click(await screen.findByLabelText(/^CORN BREAD/))
  await press('Add 2 recipes')
  await press('Undo')
  await screen.findByText(/^Taken out again/)
  await act(async () => (location.hash = '#found'))
  await screen.findByRole('heading', { name: '3 recipes found' })
  await screen.findByRole('button', { name: 'Add 2 recipes' })
})

test('recipes that another tab added meanwhile are not added twice', async () => {
  open()
  await paste(three)
  await screen.findByRole('button', { name: 'Add 3 recipes' })
  await save({ records: [newRecord(makeRecipe({ title: 'Soda bread' }))] })
  await press('Add 3 recipes')
  await screen.findByText(/^Added 2 recipes\./)
  expect(await titles()).toEqual(['CORN BREAD', 'EGG BREAD', 'Soda bread'])
})

test('a file that cannot be read says so', async () => {
  open()
  const input = (await screen.findByText('Open a Word file')).querySelector('input')
  await user.upload(input, new File(['{\\rtf1 x}'], 'old.docx'), { applyAccept: false })
  await screen.findByText(/older kind of file/)
})

const one = 'Buns\n1 cup flour\nMix and bake until brown.'

test('a waiting recipe can be deleted where it is checked, and Undo brings it back with corrections', async () => {
  open()
  await paste(one)
  await change('What is “1 cup flour”?', 'skip')
  await press('Delete it')
  await screen.findByText(/Deleted “Buns”/)
  await screen.findByText('Have it written down already?')
  expect(localStorage.getItem('typing found')).toBe(null)
  await press('Undo')
  await screen.findByText('1 recipe waiting to be added.')
  await follow('Go on with it')
  expect((await screen.findByLabelText('What is “1 cup flour”?')).value).toBe('skip')
})

test('waiting recipes can be deleted from the Add page, and stay deleted', async () => {
  const { unmount } = open()
  await paste(three)
  await follow('Back to Add a recipe')
  await screen.findByText('3 recipes waiting to be added.')
  await press('Delete them')
  await screen.findByText(/Deleted 3 recipes/)
  await act(unmount)
  open()
  await screen.findByText('Have it written down already?')
  expect(await titles()).toEqual([])
})

test('Undo keeps what was brought in after deleting', async () => {
  open()
  await paste(three)
  await press('Delete them')
  await paste(one)
  await press('Undo')
  await screen.findByRole('heading', { name: '4 recipes found' })
  screen.getByText('Buns')
  screen.getByText('EGG BREAD')
})

test('a double tap on Delete leaves a half-typed recipe alone', async () => {
  open()
  await paste(one)
  await follow('Back to Add a recipe')
  fireEvent.input(await screen.findByLabelText(/^Title/), { target: { value: 'Half' } })
  await follow('Go on with it')
  await press('Delete it')
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
  expect((await screen.findByLabelText(/^Title/)).value).toBe('Half')
})

const file = (text) => new File([text], 'more.txt', { type: 'text/plain' })

test('opening a file keeps the recipe that is waiting', async () => {
  open()
  await paste(one)
  await follow('Back to Add a recipe')
  await user.upload(await screen.findByLabelText('Open a Word file'), file('Soup\n2 carrots\nCook until soft.'))
  await screen.findByRole('heading', { name: '2 recipes found' })
  screen.getByText('Buns')
  screen.getByText('Soup')
})

test('pasting something else keeps the recipe that is waiting', async () => {
  open()
  await paste(one)
  await follow('Back to Add a recipe')
  await paste('Soup\n2 carrots\nCook until soft.')
  await screen.findByRole('heading', { name: '2 recipes found' })
  screen.getByText('Buns')
})

test('the same text pasted again replaces itself, and unchanged it keeps the corrections', async () => {
  open()
  await paste(one)
  await change('What is “1 cup flour”?', 'skip')
  await follow('Back to Add a recipe')
  await follow('Paste text')
  await press('Next: check it')
  expect((await screen.findByLabelText('What is “1 cup flour”?')).value).toBe('skip')
  await follow('Back to Add a recipe')
  await paste(one.replace('1 cup', '2 cups'))
  await screen.findByRole('heading', { name: 'Is this right?' })
  await screen.findByLabelText('What is “2 cups flour”?')
})

test('a corrected text replaces only itself when another pasted recipe is waiting', async () => {
  open()
  await paste(one)
  await follow('Back to Add a recipe')
  await paste('Pie\n3 plums\nBake until soft.')
  await screen.findByRole('heading', { name: '2 recipes found' })
  await follow('Back to Add a recipe')
  await paste('Pie\n4 plums\nBake until soft.')
  await screen.findByRole('heading', { name: '2 recipes found' })
  screen.getByText('Buns')
  await follow('Look at Pie')
  await screen.findByLabelText('What is “4 plums”?')
})
