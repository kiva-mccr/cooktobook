// @vitest-environment jsdom
// Purpose: prints a binder and then only its changes, the way a person does,
// with a stand-in for the typesetter.
import 'fake-indexeddb/auto'
import { act, cleanup, render, screen, waitFor } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../src/app/app.jsx'
import { makeCopy } from '../src/app/backup.js'
import { changedRecord, load, newRecord, save } from '../src/app/store.js'
import { bookPages } from '../src/book/pages.js'
import { makePdf } from '../src/book/background.js'
import { noChoices } from '../src/engine/check.js'
import { makeRecipe } from '../src/engine/recipe.js'

vi.mock('../src/book/background.js', () => ({ makePdf: vi.fn(), makePages: vi.fn() }))

const user = userEvent.setup()
const press = async (name) => user.click(await screen.findByRole('button', { name }))
const follow = async (name) => user.click(await screen.findByRole('link', { name }))
const tick = async (name) => user.click(await screen.findByLabelText(name))
const make = (title, category) => newRecord(makeRecipe({ title, category, ingredients: '1 cup milk' }))
const open = (hash = '') => {
  cleanup()
  location.hash = hash
  render(<App />)
}
const printed = () => makePdf.mock.lastCall[1].only

beforeEach(async () => {
  vi.stubGlobal('scrollTo', () => {})
  localStorage.clear()
  makePdf.mockReset().mockImplementation(async (book, options) => (bookPages(book, options), new Uint8Array([1])))
  URL.createObjectURL = vi.fn(() => 'blob:book')
  URL.revokeObjectURL = vi.fn()
  await save({
    gone: (await load()).records.map((r) => r.key),
    records: [make('Buns', 'Breads'), make('Soup', 'Soups')],
    choices: noChoices,
    binders: { first: null },
  })
})
afterEach(() => act(cleanup))

async function printBinder() {
  open('#book')
  await press('Make the PDF')
  await press('They’re in my binder')
  await screen.findByText('Your binder is up to date.')
}

test('after printing the binder, a new recipe is printed alone', async () => {
  await printBinder()
  await save({ records: [make('Loaf', 'Breads')] })
  open()
  await screen.findByText('1 recipe has changed since you last printed your binder.')
  await follow('Print the changes')
  await screen.findByText('New. Goes in Breads, after Buns.')
  await press('Make the PDF')
  await screen.findByRole('link', { name: 'Download PDF' })
  expect(printed()).toMatchObject({ recipes: ['loaf'], contents: [{ name: 'Breads', titles: ['Buns', 'Loaf'] }], index: [] })
  await press('They’re in my binder')
  await screen.findByText('Your binder is up to date, except its indexes.')
  await follow('Print the indexes')
  await press('Make the PDF')
  await waitFor(async () => expect((await load()).binders.first.made).toBeTruthy())
  await press('They’re in my binder')
  expect(printed()).toMatchObject({ recipes: [], contents: [] })
  expect(printed().index).toHaveLength(3)
  await screen.findByText('Your binder is up to date.')
  await press('Undo')
  await screen.findByText(/last binder PDF in the binder/)
})

test('a new chapter also gets its section page', async () => {
  open('#book')
  await tick('Name only')
  await press('Make the PDF')
  await press('They’re in my binder')
  await screen.findByText('Your binder is up to date.')
  await save({ records: [make('Pie', 'Pies')] })
  open('#changes')
  await screen.findByText('Chapter page')
  await screen.findByText('Pies. New. Goes in front of its chapter.')
  await press('Make the PDF')
  await screen.findByRole('link', { name: 'Download PDF' })
  expect(makePdf.mock.lastCall[1]).toMatchObject({ sections: 'name', only: { recipes: ['pie'], sections: ['Pies'] } })
})

test('chapter pages with recipes come with one list of contents', async () => {
  open('#book')
  await tick('Name and recipes')
  await press('Make the PDF')
  await press('They’re in my binder')
  await screen.findByText('Your binder is up to date.')
  await save({ records: [make('Pie', 'Pies')] })
  open('#changes')
  await screen.findByText(/^Goes in front of the first chapter/)
  await screen.findByText(/^Pies\. Goes in front of its chapter/)
  await press('Make the PDF')
  await screen.findByRole('link', { name: 'Download PDF' })
  // Recipes are kept by a random key, so the first two chapters come in either order.
  const chapters = printed().contents.map((c) => c.name)
  expect(chapters.slice(0, 2).sort()).toEqual(['Breads', 'Soups'])
  expect(chapters.slice(2)).toEqual(['Pies'])
  expect(printed().sections).toEqual(['Pies'])
})

test('the question about the last PDF outlives a reload, and can be dismissed', async () => {
  open('#book')
  await press('Make the PDF')
  await screen.findByRole('button', { name: 'They’re in my binder' })
  await waitFor(async () => expect((await load()).binders.first?.made).toBeTruthy())
  open()
  await press('No, forget that PDF')
  await waitFor(() => expect(screen.queryByText(/binder/)).toBe(null))
  expect((await load()).binders.first.now).toBe(null)
})

test('an unticked recipe is left for later', async () => {
  await printBinder()
  await save({ records: [make('Loaf', 'Breads'), make('Rolls', 'Breads')] })
  open('#changes')
  await tick('Loaf')
  await press('Make the PDF')
  await press('They’re in my binder')
  expect(printed()).toMatchObject({ recipes: ['rolls'], contents: [{ titles: ['Buns', 'Rolls'] }] })
  await screen.findByText('1 recipe has changed since you last printed your binder.')
})

test('only something to take out needs no PDF', async () => {
  await printBinder()
  const soup = (await load()).records.find((r) => r.book.recipes[0].id === 'soup')
  await save({ gone: [soup.key] })
  open('#changes')
  await screen.findByText('No longer in this book. Take its sheet out of Soups.')
  await screen.findByText('Contents: Soups')
  await press('I’ve taken it out')
  await screen.findByText('Your binder is up to date, except its indexes.')
  expect(makePdf).toHaveBeenCalledTimes(1)
})

test('a binder printed earlier can be marked as up to date', async () => {
  open('#book')
  await press('My binder is up to date')
  await screen.findByText('Your binder needs new contents sheets.')
  await follow('Print them')
  await screen.findByText(/Each chapter now has its own/)
})

test('a booklet of a few recipes leaves the binder alone', async () => {
  await printBinder()
  open('#book')
  await tick('Choose')
  await tick('Soup')
  await press('Make the PDF')
  await screen.findByRole('link', { name: 'Download PDF' })
  expect(screen.queryByRole('button', { name: 'They’re in my binder' })).toBe(null)
  expect((await load()).binders.first.made).toBe(null)
})

test('a change made elsewhere takes the finished PDF away', async () => {
  await printBinder()
  const loaf = make('Loaf', 'Breads')
  await save({ records: [loaf] })
  open('#changes')
  await press('Make the PDF')
  await screen.findByRole('link', { name: 'Download PDF' })
  const other = new BroadcastChannel('cooktobook')
  await save({ records: [changedRecord(loaf, { ...loaf.book, recipes: [{ ...loaf.book.recipes[0], intro: 'New' }] })] })
  other.postMessage('saved')
  await waitFor(() => expect(screen.queryByRole('link', { name: 'Download PDF' })).toBe(null))
  other.close()
})

test('what another tab did with its PDF does not lose the binder', async () => {
  await printBinder()
  await save({ records: [make('Loaf', 'Breads')] })
  open('#changes')
  await press('Make the PDF')
  await screen.findByRole('link', { name: 'Download PDF' })
  await waitFor(async () => expect((await load()).binders.first.made).toBeTruthy())
  const { first: binder } = (await load()).binders
  await save({ binders: { first: { ...binder, made: null } } })
  await press('They’re in my binder')
  await screen.findByText('Your binder is up to date, except its indexes.')
  expect(Object.keys((await load()).binders.first.now.sheets)).toHaveLength(3)
})

test('a binder that leaves out a recipe can be printed again', async () => {
  open('#book')
  await tick('Choose')
  await tick('Soup')
  await press('Make the PDF')
  await press('They’re in my binder')
  await screen.findByText('1 recipe has changed since you last printed your binder.')
  open('#book')
  await tick('Choose')
  await tick('Soup')
  await tick('Editorial')
  await press('Make the PDF')
  await press('They’re in my binder')
  await waitFor(async () => expect((await load()).binders.first.now.look.style).toBe('editorial'))
})

test('a copy also brings the matches to lines waiting here, so the binder stays right', async () => {
  const dusty = newRecord(makeRecipe({ title: 'Dusty', ingredients: '1 cup unicorn dust' }))
  await save({ records: [dusty] })
  const copy = makeCopy({ records: [dusty], choices: { ...noChoices, picks: { 'unicorn dust': 'bread flour' } } })
  open()
  await user.click(await screen.findByRole('link', { name: 'Kept on this device only' }))
  await user.upload(await screen.findByLabelText('Restore a backup'), new File([copy], 'copy.json', { type: 'application/json' }))
  await waitFor(async () => expect((await load()).records.find((r) => r.key === dusty.key).book.ingredients[0].status).toBe('weighed'))
  await press('Undo')
  await waitFor(async () => expect((await load()).records.find((r) => r.key === dusty.key).book.ingredients[0].status).toBe('flagged'))
})

test('a linked recipe from another book is offered, and printed only when ticked', async () => {
  await printBinder()
  const recipe = (title, category, ingredients, books) => newRecord(makeRecipe({ title, category, ingredients }), books)
  await save({
    records: [
      recipe('Pancakes', 'Breads', '2 cups buttermilk\nor make Quick buttermilk'),
      recipe('Quick buttermilk', 'Basics', '1 cup milk\nor make Fresh milk', []),
      recipe('Fresh milk', 'Basics', '1 cup water', []),
    ],
  })
  open()
  await screen.findByText('1 recipe has changed since you last printed your binder.')
  await follow('Print the changes')
  await screen.findByText('Not in this book, but Pancakes links to it.')
  expect(screen.getByLabelText('Quick buttermilk').checked).toBe(false)
  expect(screen.queryByLabelText('Fresh milk')).toBe(null)
  await press('Make the PDF')
  await screen.findByRole('link', { name: 'Download PDF' })
  expect(printed().recipes).toEqual(['pancakes'])

  // Ticking makes that PDF out of date, and offers what the new one links to.
  await tick('Quick buttermilk')
  expect(screen.queryByRole('link', { name: 'Download PDF' })).toBe(null)
  await screen.findByText('New. Goes in Basics, first.')
  await screen.findByText('Not in this book, but Quick buttermilk links to it.')
  await tick('Fresh milk')
  await waitFor(() => expect(screen.getByLabelText('Fresh milk').checked).toBe(true))
  // Without the recipe between them, it is not wanted either.
  await tick('Quick buttermilk')
  expect(screen.queryByLabelText('Fresh milk')).toBe(null)
  await tick('Quick buttermilk')
  expect((await screen.findByLabelText('Fresh milk')).checked).toBe(true)
  await tick('Fresh milk')
  await press('Make the PDF')
  await screen.findByRole('link', { name: 'Download PDF' })
  expect([...printed().recipes].sort()).toEqual(['pancakes', 'quick-buttermilk'])
  expect(
    printed()
      .contents.map((c) => c.name)
      .sort(),
  ).toEqual(['Basics', 'Breads'])
  await press('They’re in my binder')
  await screen.findByText('Your binder is up to date, except its indexes.')

  // From now on it is one of the binder's recipes. The other is still offered, with nothing else to print.
  await follow('Print the indexes')
  await screen.findByText('Not in this book, but Quick buttermilk links to it.')
  expect(screen.queryByLabelText('Quick buttermilk')).toBe(null)
  // The sheet that links to it says where it is, so that one prints again.
  await tick('Fresh milk')
  await screen.findByText('Changed. Swap it for the old sheet in Basics.')
})
