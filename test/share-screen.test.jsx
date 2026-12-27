// @vitest-environment jsdom
// Purpose: shares a recipe and opens the link, the way two people would.
//
// Rules and pitfalls:
// - Clean up inside act(), as in app.test.jsx.
// - The simulated browser's Blob cannot be streamed, so Node's own is used.
import 'fake-indexeddb/auto'
import { Blob } from 'node:buffer'
import { act, cleanup, render, screen, waitFor } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../src/app/app.jsx'
import { load, newRecord, save } from '../src/app/store.js'
import { noChoices } from '../src/engine/check.js'
import { makeRecipe } from '../src/engine/recipe.js'

vi.mock('../src/book/background.js', () => ({ makePdf: vi.fn(), makePages: vi.fn() }))

const user = userEvent.setup()
const press = async (name) => user.click(await screen.findByRole('button', { name }))
const linkOf = async () => {
  const field = await screen.findByLabelText('Link to this recipe')
  await waitFor(() => expect(field.value).toContain('#shared/'))
  return field.value
}
const clear = async () => save({ gone: (await load()).records.map((r) => r.key), choices: noChoices })
const open = (hash) => {
  location.hash = hash
  return render(<App />)
}

beforeEach(async () => {
  vi.stubGlobal('scrollTo', () => {})
  vi.stubGlobal('Blob', Blob)
  localStorage.clear()
  await clear()
  const book = makeRecipe({ title: 'Buns', ingredients: '1 cup flour', steps: 'Bake.' })
  book.notes = [{ id: 'n', recipeId: 'buns', on: null, kind: 'story', text: 'Our secret.' }]
  await save({ records: [newRecord(book)] })
})
afterEach(async () => act(cleanup))

test('a recipe goes to a friend by link, and is saved only when they add it', async () => {
  open('#recipe/buns')
  await user.click(await screen.findByRole('link', { name: 'Share' }))
  await screen.findByText(/recipes that are yours to share/)
  const link = await linkOf()
  const copied = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
  await press('Copy the link')
  await screen.findByText('Copied. Paste it in a message.')
  expect(copied).toHaveBeenCalledWith(link)
  await user.click(screen.getByLabelText('Include notes marked as stories'))
  await waitFor(() => expect(screen.getByLabelText('Link to this recipe').value.length).toBeGreaterThan(link.length))

  await act(cleanup)
  await clear()
  open(link.split('#')[1])
  await screen.findByRole('heading', { name: 'Buns' })
  await screen.findByText('120 g')
  expect(screen.queryByText('Our secret.')).toBe(null)
  expect(screen.queryByRole('link', { name: 'Edit' })).toBe(null)
  expect((await load()).records).toEqual([])
  await press('Add to my recipes')
  await screen.findByText('Saved on this device.')
  await screen.findByRole('link', { name: 'Edit' })
  expect((await load()).records.map((r) => r.book.recipes[0].id)).toEqual(['buns'])
  await press('Undo')
  await waitFor(async () => expect((await load()).records).toEqual([]))
})

test('a second recipe with the same name is kept beside the first', async () => {
  open('#share/buns')
  const link = await linkOf()
  await act(() => {
    location.hash = link.split('#')[1]
  })
  await screen.findByText(/You already have a recipe called “Buns”/)
  await press('Add to my recipes')
  await waitFor(async () => expect((await load()).records.map((r) => r.book.recipes[0].id).sort()).toEqual(['buns', 'buns-2']))
})

test('stories ticked for one recipe are not ticked for the next', async () => {
  await save({
    records: [
      newRecord({
        ...makeRecipe({ title: 'Pie', steps: 'Bake.' }),
        notes: [{ id: 'p', recipeId: 'pie', on: null, kind: 'story', text: 'Private.' }],
      }),
    ],
  })
  open('#share/buns')
  await user.click(await screen.findByLabelText('Include notes marked as stories'))
  await act(() => {
    location.hash = '#share/pie'
  })
  await screen.findByRole('heading', { name: 'Share Pie' })
  expect(screen.getByLabelText('Include notes marked as stories').checked).toBe(false)
})

test('a cut-off link says so', async () => {
  open('#shared/abc')
  await screen.findByText(/This link is not complete/)
})

test('a recipe’s link can be pasted on the Friends page', async () => {
  open('#share/buns')
  const link = await linkOf()
  await act(() => {
    location.hash = '#friends'
  })
  await user.click(await screen.findByLabelText('Paste a friend’s link'))
  await user.paste(link)
  await press('Open')
  await screen.findByText(/You already have a recipe called “Buns”/)
})
