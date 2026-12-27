// @vitest-environment jsdom
// Purpose: uses the app the way a person does: type, check, save, change.
//
// Rules and pitfalls:
// - The simulated browser has no layout. How it looks is checked by eye.
// - Clean up inside act(). Preact otherwise finishes unmounting later, which
//   fails if the simulated browser is gone by then.
// - Tests share one device storage, so each starts by emptying it.
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../src/app/app.jsx'
import { makeCopy } from '../src/app/backup.js'
import { makePdf } from '../src/book/background.js'
import * as store from '../src/app/store.js'
import { noChoices } from '../src/engine/check.js'
import { makeRecipe, reviseRecipe, typedText } from '../src/engine/recipe.js'

vi.mock('../src/book/background.js', () => ({ makePdf: vi.fn(), makePages: vi.fn() }))

const user = userEvent.setup()
const { load, newRecord, save } = store
const button = (name) => screen.findByRole('button', { name })
const press = async (name) => user.click(await button(name))
const follow = async (name) => user.click(await screen.findByRole('link', { name }))
const type = async (label, text) => fireEvent.input(await screen.findByLabelText(label), { target: { value: text } })
const add = (title, ingredients, more = {}) => save({ records: [newRecord(makeRecipe({ title, ingredients, ...more }))] })
const open = (hash = '') => {
  location.hash = hash
  return render(<App />)
}

/** Types a new recipe and goes to the weight check. */
const check = async (title, ingredients) => {
  open('#add')
  await type(/^Title/, title)
  await type(/^Ingredients/, ingredients)
  await press('Next: check the weights')
}

beforeEach(async () => {
  vi.stubGlobal('scrollTo', () => {})
  localStorage.clear()
  await save({ gone: (await load()).records.map((r) => r.key), choices: noChoices })
})
afterEach(async () => {
  await act(cleanup)
  vi.restoreAllMocks()
})

test('typing a first recipe, checking it and saving it', async () => {
  open()
  await follow('Add your first recipe')
  await press('Next: check the weights')
  await screen.findByText('Give the recipe a title.')
  await type(/^Title/, 'Buns')
  await type(/^Ingredients/, '1 cup flour\n1 tsp salt')
  await type(/^Method/, 'Mix.\nBake.')
  await press('Next: check the weights')
  await screen.findByText('1 line needs you.')
  await press('Table')
  await screen.findByText('Nothing needs you.')
  await press('Save recipe')
  await screen.findByRole('heading', { name: 'Buns' })
  await screen.findByText('Saved on this device.')
  await screen.findByText('6 g')
  expect((await load()).choices.picks).toEqual({})
  expect(localStorage.getItem('typing')).toBe(null)
})

test('the code on GitHub is one tap away, on the first screen and under the list', async () => {
  const hub = async () => (await screen.findByRole('link', { name: 'Crumbmark on GitHub' })).getAttribute('href')
  open()
  await screen.findByText('Restore a backup')
  expect(await hub()).toBe('https://github.com/kiva-mccr/crumbmark')
  await act(cleanup)
  await add('Buns', '1 cup flour')
  open()
  await screen.findByRole('link', { name: 'Kept on this device only' })
  expect(await hub()).toBe('https://github.com/kiva-mccr/crumbmark')
})

test('a first visitor can look at an example, and nothing is saved until it is added', async () => {
  open()
  await screen.findByRole('img', { name: /printed page/ })
  await follow('See an example')
  await screen.findByRole('heading', { name: 'Banana bread' })
  await screen.findByText('Grandpa always left these out.')
  expect(screen.getByRole('link', { name: 'Back to Crumbmark' }).getAttribute('href')).toBe('#recipes')
  expect((await load()).records).toEqual([])
  await press('Add to my recipes')
  await screen.findByText('Saved on this device.')
  const [{ book }] = (await load()).records
  expect(book.notes).toHaveLength(5)
  expect(book.ingredients.filter((line) => line.status === 'flagged')).toEqual([])
})

test('numbered steps in a new recipe are not numbered twice, also after going back', async () => {
  open('#add')
  await type(/^Title/, 'Buns')
  await type(/^Ingredients/, '• 1 cup flour')
  await type(/^Method/, '1. Mix.\n2. Bake.')
  await press('Next: check the weights')
  await button('Save recipe')
  await act(() => (location.hash = '#add'))
  await press('Next: check the weights')
  await press('Save recipe')
  await screen.findByText('Saved on this device.')
  const [{ book }] = (await load()).records
  expect(book.steps.map((step) => step.text)).toEqual(['Mix.', 'Bake.'])
  expect(book.ingredients).toMatchObject([{ original: '1 cup flour', grams: 120 }])
})

test('questions come first, and the other lines are folded until asked for', async () => {
  await check('Bread', '1 cup flour\n2 eggs\n1 tsp salt')
  await screen.findByText('1 line needs you.')
  const names = [...document.querySelectorAll('.need .result .btn')].map((el) => el.textContent)
  expect(names).toEqual(['Table', 'Kosher, Diamond Crystal', 'Kosher, Morton', 'Sea, not flakes', 'Other salt', 'No weight'])
  expect(screen.queryByText('120 g')).toBe(null)
  await press('Sea, not flakes')
  await screen.findByText('5.6 g')
  await screen.findByText('Nothing needs you.')
  await press('Show the 2 lines that look right')
  const flour = await button('1 cup flour 120 g')
  expect([...flour.querySelectorAll('u')].map((u) => [u.className, u.textContent])).toEqual([
    ['quantity', '1'],
    ['unit', 'cup'],
    ['ingredient', 'flour'],
  ])
  await user.click(flour)
  await button('flour, ingredient')
  await press('Hide the 2 lines that look right')
  expect(screen.queryByRole('button', { name: 'flour, ingredient' })).toBe(null)
})

test('without a question, every line is there at once', async () => {
  await check('Bread', '1 cup flour')
  await button('1 cup flour 120 g')
  expect(screen.queryByRole('button', { name: /look right/ })).toBe(null)
})

test('a recipe from before there were drinks can be edited', async () => {
  const record = newRecord(makeRecipe({ title: 'Soup', ingredients: '1 cup milk' }))
  delete record.book.recipes[0].kind
  await save({ records: [record] })
  open('#edit/soup')
  await button('Save recipe')
})

test('a pick also fills in lines waiting in other recipes', async () => {
  await add('Soup', '2 cups strong flour\n2 tsp salt')
  await check('Bread', '1 cup strong flour\n1 tsp salt')
  await press('Table')
  await press('Use “bread flour”')
  expect((await load()).records[0].book.ingredients[0].grams).toBe(null)
  await press('Save recipe')
  await screen.findByText(/1 line in other recipes got a weight too/)
  expect((await load()).records.map((r) => Math.round(r.book.ingredients[0].grams)).sort()).toEqual([120, 240])
  // Salt differs from recipe to recipe, so it is not filled in.
  expect((await load()).records.map((r) => r.book.ingredients[1].reason).sort()).toEqual(['', 'which salt?'])
})

test('leaving the checker without saving changes nothing', async () => {
  await add('Bread', '1 tsp salt')
  open('#edit/bread')
  await type(/^Ingredients/, '2 tsp salt')
  await press('Next: check the weights')
  await press('No weight')
  await follow('Back to Edit recipe')
  await follow('Back to Bread')
  await follow('Edit 1')
  expect((await load()).records[0].book.ingredients).toMatchObject([{ original: '1 tsp salt', status: 'flagged' }])
})

test('back names the page one level up, and the list has none', async () => {
  await add('Bread', '1 cup flour')
  open('#edit/bread')
  await type(/^Ingredients/, '2 cups flour')
  await press('Next: check the weights')
  await follow('Back to Edit recipe')
  await follow('Back to Bread')
  await follow('Back to Our recipes')
  await follow('Print this book')
  await follow('Back to Our recipes')
  await screen.findByRole('heading', { name: 'Our recipes' })
  expect(screen.queryByRole('link', { name: /^Back/ })).toBe(null)
  await screen.findByRole('link', { name: 'Crumbmark' })
})

test('an edit that leaves the ingredients alone saves without the weight check', async () => {
  await add('Bread', '1 cup flour\n1 tsp salt', { steps: 'Mix.' })
  const before = (await load()).records[0].book.ingredients
  open('#edit/bread')
  await type(/^Method/, 'Mix.\nBake.')
  await type(/^Ingredients/, '2 cups flour')
  await button('Next: check the weights')
  await type(/^Ingredients/, '1 cup flour\n1 tsp salt')
  await press('Save recipe')
  await screen.findByText('Batch size')
  const [{ book }] = (await load()).records
  expect(book.steps.map((s) => s.text)).toEqual(['Mix.', 'Bake.'])
  expect(book.ingredients).toEqual(before)
  expect(localStorage.getItem('typing ' + (await load()).records[0].key)).toBe(null)
})

test('going back while typing keeps the text', async () => {
  await add('Bread', '1 cup flour')
  open('#edit/bread')
  await type(/^Ingredients/, '2 cups flour')
  await follow('Back to Bread')
  await follow('Edit')
  await press('Edit as text')
  expect((await screen.findByLabelText(/^Ingredients/)).value).toBe('2 cups flour')
})

test('correcting a part by tapping it', async () => {
  await check('Bread', '1 cup lovely flour')
  await press('lovely, ingredient')
  await press('none of these')
  await screen.findByText(/all-purpose flour, 120 g per cup/)
})

test('choosing from the table, and giving your own weight', async () => {
  await check('Jam tart', '1 cup cherry jam\n1 cup zzz')
  await user.click((await screen.findAllByRole('button', { name: 'Choose a match' }))[0])
  await type('Search the weight table', 'honey')
  await press(/^honey/)
  await screen.findByText(/^honey, .*\(your choice\)/)
  await press('Choose another')
  await type(/^Or 1 US cup/, '90,5')
  await press('Use my own')
  await screen.findByText(/^cherry jam \(my own weight\), 90.5 g per cup/)
})

test('editing keeps notes and says when one had to move', async () => {
  const record = newRecord(makeRecipe({ title: 'Bread', ingredients: '1 cup flour\n2 eggs' }))
  record.book.notes = [{ id: 'n', recipeId: 'bread', on: record.book.ingredients[1].id, kind: 'tip', text: 'Large ones.' }]
  await save({ records: [record] })
  open('#edit/bread')
  await type(/^Ingredients/, '1 cup flour')
  await press('Next: check the weights')
  await press('Save recipe')
  await screen.findByText(/1 note moved to the end/)
  expect((await load()).records[0].book.notes[0].on).toBe(null)
})

test('typed text survives a reload', async () => {
  const { unmount } = open('#add')
  await type('Title', 'Half a recipe')
  unmount()
  open('#check')
  await waitFor(async () => expect((await screen.findByLabelText('Title')).value).toBe('Half a recipe'))
})

test('going back from the checker keeps what was corrected', async () => {
  open('#add')
  await type('Title', 'Bread')
  await type(/^Ingredients/, '1 cup lovely flour')
  await press('Next: check the weights')
  await press('No weight')
  await follow('Back to Add a recipe')
  await type(/^Ingredients/, '1 cup lovely flour\n1 egg')
  await press('Next: check the weights')
  await screen.findByText('Nothing needs you.')
})

test('a deleted recipe can be put back', async () => {
  await add('Bread', '1 cup flour')
  open('#edit/bread')
  await press('Delete recipe')
  await screen.findByText('Add your first recipe')
  await press('Undo')
  await screen.findByRole('link', { name: 'Bread' })
})

test('the list is by chapter, and can be searched by ingredient', async () => {
  await add('Zebra cake', '1 cup flour', { category: 'Cakes' })
  await add('Apple cake', '3 apples', { category: 'Cakes' })
  await add('Toast', '1 slice bread')
  open()
  await screen.findByText('Cakes')
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Cakes', 'Other recipes'])
  const titles = () =>
    within(screen.getByRole('main'))
      .getAllByRole('listitem')
      .map((li) => li.textContent)
  expect(titles()).toEqual(['Apple cake', 'Zebra cake', 'Toast'])
  await type('Search recipes', 'apples')
  expect(titles()).toEqual(['Apple cake'])
})

test('opening a copy adds its recipes, and can be undone', async () => {
  open()
  const text = makeCopy({ records: [newRecord(makeRecipe({ title: 'Bread' }))], choices: noChoices })
  await user.upload(await screen.findByLabelText('Restore a backup'), new File([text], 'copy.json', { type: 'application/json' }))
  await screen.findByText(/Backup restored: 1 added/)
  await press('Undo')
  await screen.findByText('Add your first recipe')
  await user.upload(await screen.findByLabelText('Restore a backup'), new File(['no'], 'copy.json', { type: 'application/json' }))
  await screen.findByText('This file is not a Crumbmark backup.')
})

test('the line at the end of the list leads to saving and restoring a backup', async () => {
  await save({ records: [newRecord(makeRecipe({ title: 'Bread' }))] })
  open()
  await user.click(await screen.findByRole('link', { name: 'Kept on this device only' }))
  // Without an online storage service, nothing is said about one.
  await screen.findByRole('heading', { name: 'Where your recipes are kept' })
  expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Where your recipes are kept', 'Backup file'])
  let saved
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = (blob) => ((saved = blob), 'blob:x')
      static revokeObjectURL = () => {}
    },
  )
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  await press('Save a backup')
  await waitFor(() => expect(click).toHaveBeenCalled())
  await save({ gone: (await load()).records.map((r) => r.key) })
  cleanup()
  open('#places')
  await user.upload(
    await screen.findByLabelText('Restore a backup'),
    new File([await saved.text()], 'copy.json', { type: 'application/json' }),
  )
  await screen.findByText(/Backup restored: 1 added/)
  expect((await load()).records.map((r) => r.book.recipes[0].title)).toEqual(['Bread'])
})

test('a save that fails says so and loses nothing', async () => {
  open('#add')
  await type('Title', 'Bread')
  await press('Next: check the weights')
  vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(() => {
    throw new Error('full')
  })
  await press('Save recipe')
  await screen.findByText(/could not be saved/)
  vi.restoreAllMocks()
  await press('Save recipe')
  await screen.findByText('Saved on this device.')
})

test('a change made in another tab is kept, or can be put back', async () => {
  await add('Bread', '1 tsp salt\n1 cup zzz')
  open('#edit/bread')
  await type(/^Ingredients/, '1 tsp salt\n1 cup zzz\n2 eggs')
  await press('Next: check the weights')
  await user.click((await screen.findAllByRole('button', { name: 'No weight' }))[1])
  const [other] = (await load()).records
  const note = { id: 'n', recipeId: 'bread', on: null, kind: 'tip', text: 'From the other tab.' }
  const theirs = { ...other, book: { ...other.book, notes: [note], recipes: [{ ...other.book.recipes[0], yield: '2 loaves' }] } }
  const tab = new BroadcastChannel('cooktobook')
  await save({ records: [theirs], choices: { picks: { flour: 'bread flour' }, own: [] } })
  tab.postMessage('saved')
  await new Promise((done) => setTimeout(done, 50))
  await press('Table')
  await press('Save recipe')
  await screen.findByText(/replaced a change made in the meantime/)
  const now = await load()
  expect(now.records[0].book.notes).toEqual([note])
  expect(now.choices.picks).toEqual({ flour: 'bread flour' })
  await press('Undo')
  await screen.findByText('2 loaves')
  tab.close()
})

// Another tab saves, and this one hears of it.
async function elsewhere(change) {
  await change()
  const tab = new BroadcastChannel('cooktobook')
  tab.postMessage('saved')
  await new Promise((done) => setTimeout(done, 50))
  tab.close()
}

test('a form left open while another tab saves says what it replaced', async () => {
  await add('Bread', '1 cup flour')
  open('#edit/bread')
  await screen.findByLabelText(/^Makes/)
  const [record] = (await load()).records
  await elsewhere(() => save({ records: [{ ...record, book: { ...makeRecipe({ title: 'Bread', ingredients: '1 cup flour\n2 eggs' }) } }] }))
  await type(/^Makes/, '1 loaf')
  await press('Next: check the weights')
  await press('Save recipe')
  await screen.findByText(/replaced a change made in the meantime/)
  await press('Undo')
  await screen.findByText('2 eggs')
})

test('typing goes on when the recipe is deleted in another tab', async () => {
  await add('Bread', '1 cup flour')
  open('#edit/bread')
  await type(/^Makes/, '1 loaf')
  const [{ key }] = (await load()).records
  await elsewhere(() => (localStorage.clear(), save({ gone: [key] })))
  await press('Save recipe')
  await screen.findByText('1 loaf')
  expect((await load()).records).toHaveLength(1)
})

test('two tabs adding a recipe do not mix up their text', async () => {
  open('#add')
  await type('Title', 'Mine')
  await press('Next: check the weights')
  localStorage.setItem('typing new', JSON.stringify({ text: { title: 'Theirs' } }))
  await follow('Back to Add a recipe')
  expect((await screen.findByLabelText('Title')).value).toBe('Mine')
})

test('changing one line keeps text that was not saved yet', async () => {
  await add('Bread', '1 tsp salt')
  open('#edit/bread')
  await type(/^Ingredients/, '1 tsp salt\n2 eggs')
  location.hash = '#lines/bread'
  await press(/^1 tsp salt/)
  await press('Table')
  await press('Save')
  await screen.findByText('Saved on this device.')
  await press('Edit as text')
  expect((await screen.findByLabelText(/^Ingredients/)).value).toBe('1 tsp salt\n2 eggs')
  await press('Next: check the weights')
  await screen.findByText('Nothing needs you.')
  await press('Save recipe')
  await screen.findByRole('link', { name: 'Edit' })
})

test('two new recipes with one name both stay reachable', async () => {
  open('#add')
  await type('Title', 'Buns')
  await press('Next: check the weights')
  await add('Buns', '1 egg')
  const tab = new BroadcastChannel('cooktobook')
  tab.postMessage('saved')
  await new Promise((done) => setTimeout(done, 50))
  await press('Save recipe')
  await screen.findByText('Saved on this device.')
  expect((await load()).records.map((r) => r.book.recipes[0].id).sort()).toEqual(['buns', 'buns-2'])
  tab.close()
})

test('a half-typed recipe survives work on another one', async () => {
  await add('Bread', '1 tsp salt')
  open('#add')
  await type('Title', 'Half a recipe')
  cleanup()
  open('#edit/bread')
  await type(/^Makes/, '1 loaf')
  await press('Cancel')
  await follow('Edit 1')
  await press(/^1 tsp salt/)
  await press('No weight')
  await press('Save')
  await screen.findByText('Saved on this device.')
  cleanup()
  open('#add')
  expect((await screen.findByLabelText('Title')).value).toBe('Half a recipe')
})

test('the keyboard stays on the line after a choice', async () => {
  await check('Bread', '1 tsp salt')
  await press('Table')
  await screen.findByText('Nothing needs you.')
  expect(document.activeElement.className).toContain('line')
})

test('a batch shows the oven, pans and time under the baking step', async () => {
  await add('Loaf', '2 cups flour', { steps: 'Mix.\nBake at 350 for 40 minutes.\nCool.' })
  open('#recipe/loaf')
  await user.click(await screen.findByLabelText('2×'))
  const box = (await screen.findByText('Baking this bigger batch')).closest('li')
  expect(box.textContent).toMatch(/^Bake at 350°F.*Pans.*Twice as many.*Start checking at 40 min/)
  await user.click(screen.getAllByLabelText('As written')[0])
  expect(screen.queryByText('Baking this bigger batch')).toBe(null)
})

test('a batch changes the amounts shown and printed, never the recipe', async () => {
  vi.mocked(makePdf).mockResolvedValue(new Uint8Array([1]))
  URL.createObjectURL = vi.fn(() => 'blob:page')
  URL.revokeObjectURL = vi.fn()
  localStorage.setItem('book', JSON.stringify({ style: 'editorial' }))
  await add('Cake', '3 eggs\n1/3 cup zest', { yield: '1 cake', steps: 'Beat 2 eggs.\nAdd 1/4 cup water.' })
  const before = JSON.stringify((await load()).records)
  open('#recipe/cake')
  await user.click(await screen.findByLabelText('½×'))
  await screen.findByText('1½ eggs')
  await screen.findByText('2 tbsp + 2 tsp zest')
  await screen.findByText('Does not divide evenly. Round up or down.')
  await screen.findByText('½ × 1 cake')
  expect((await screen.findByText('1 egg')).tagName).toBe('STRONG')
  await screen.findByText('“¼ cup water” is as first written.')
  await press('Print: half batch')
  expect((await screen.findByRole('link', { name: 'Download PDF' })).download).toBe('Cake-half-batch.pdf')
  expect(makePdf.mock.calls[0][1]).toMatchObject({ style: 'editorial', batch: 0.5 })

  await user.click(screen.getByLabelText('Other'))
  expect(screen.queryByRole('link', { name: 'Download PDF' })).toBe(null)
  expect((await button('Print this recipe')).disabled).toBe(true)
  await type('How many times the recipe', '0')
  await screen.findByText(/Type a number from 0.1 to 20/)
  await type('How many times the recipe', '1,5')
  await screen.findByText('½ cup zest')
  await type('How many times the recipe', '1 1/2')
  await screen.findByText('½ cup zest')
  await user.click(within(screen.getByRole('radiogroup', { name: 'Batch size' })).getByLabelText('As written'))
  await screen.findByText('3 eggs')
  expect(JSON.stringify((await load()).records)).toBe(before)
})

test('a new brand is asked about once, and a corrected brand is remembered', async () => {
  open('#add')
  await type(/^Title/, 'Bread')
  await type(/^Ingredients/, '2 cups King Arthur flour\n1 cup acme cheese')
  await press('Next: check the weights')
  await screen.findByText('First time with this brand. Weigh it as plain all-purpose flour?')
  await press('Yes, 240 g')
  await press('acme, ingredient')
  await press('brand')
  await press('Save recipe')
  await screen.findByText('240 g')
  const { choices } = await load()
  expect(choices.picks).toEqual({ 'king arthur flour': 'all-purpose flour' })
  expect(choices.brands).toEqual({ acme: true })
})

test('a drink is typed as one, and shows in the units this person likes', async () => {
  open('#add')
  await type(/^Title/, 'Negroni')
  await user.click(await screen.findByLabelText('Drink'))
  await type(/^Ingredients/, '1 oz Tanqueray gin\n1 oz Campari')
  await press('Next: check the weights')
  await screen.findByText('Nothing needs you.')
  await press('Save recipe')
  expect(await screen.findAllByText('30 ml')).toHaveLength(2)
  await user.click(await screen.findByLabelText('Ounces'))
  expect(screen.queryByText('30 ml')).toBeNull()
  await user.click(await screen.findByLabelText('Millilitres'))
  expect(await screen.findAllByText('30 ml')).toHaveLength(2)
  expect(JSON.parse(localStorage.getItem('units'))).toEqual({ food: 'both', drink: 'ml' })
  makePdf.mockResolvedValue(new Uint8Array())
  await press('Print this recipe')
  await waitFor(() => expect(makePdf.mock.lastCall[1].units).toEqual({ food: 'both', drink: 'ml' }))
})

test('food can be weighed in ounces', async () => {
  open('#add')
  await type(/^Title/, 'Bread')
  await type(/^Ingredients/, '2 cups all-purpose flour')
  await press('Next: check the weights')
  await screen.findByText('Nothing needs you.')
  await press('Save recipe')
  await screen.findByText('240 g')
  await user.click(await screen.findByLabelText('Ounces'))
  await screen.findByText('8.5 oz')
  expect(JSON.parse(localStorage.getItem('units'))).toEqual({ food: 'both', drink: 'both', weight: 'oz' })
  await user.click(await screen.findByLabelText('Cups and spoons'))
  expect(screen.queryByText('8.5 oz')).toBeNull()
  expect(screen.queryByLabelText('Ounces')).toBeNull()
  await user.click(within(screen.getByRole('radiogroup', { name: 'Show food in' })).getByLabelText('Both'))
  await user.click(await screen.findByLabelText('Grams'))
  await screen.findByText('240 g')
  // Nothing extra for grams, or every sheet of a binder would count as changed.
  expect(JSON.parse(localStorage.getItem('units'))).toEqual({ food: 'both', drink: 'both' })
})

test('oven temperatures and pan sizes can be shown in °C and centimeters', async () => {
  open('#add')
  await type(/^Title/, 'Cake')
  await type(/^Ingredients/, '2 cups all-purpose flour')
  await type(/^Method/, 'Bake at 350 in a 9x13 pan.')
  await press('Next: check the weights')
  await screen.findByText('Nothing needs you.')
  await press('Save recipe')
  await screen.findByText('Bake at 350°F in a 9x13 pan.')
  await user.click(await screen.findByLabelText('°C and cm'))
  expect((await screen.findByText('175°C')).closest('p').textContent).toBe('Bake at 175°C in a 23 × 33\u00a0cm pan.')
  expect(JSON.parse(localStorage.getItem('units'))).toEqual({ food: 'both', drink: 'both', oven: 'metric' })
  await user.click(within(screen.getByRole('radiogroup', { name: 'Oven and pans in' })).getByLabelText('As written'))
  await screen.findByText('Bake at 350°F in a 9x13 pan.')
  // Nothing extra, or every sheet of a binder would count as changed.
  expect(JSON.parse(localStorage.getItem('units'))).toEqual({ food: 'both', drink: 'both' })
  expect((await load()).records.at(-1).book.steps[0].text).toBe('Bake at 350 in a 9x13 pan.')
})

test('cooking a double batch: lines are crossed off, and closing the page loses nothing', async () => {
  const release = vi.fn(async () => {})
  const request = vi.fn(async () => Object.assign(new EventTarget(), { release }))
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { wakeLock: { request } }))
  await add('Buns', '1 cup flour\n2 eggs', { steps: 'Mix.\nBake.' })
  const { unmount } = open('#recipe/buns')
  await user.click(await screen.findByLabelText('2×'))
  await follow('Cook')
  await screen.findByText('Tap a line when it is done. The screen stays on.')
  await press(/^2 cups/)
  await press('Mix.')
  expect(document.activeElement).toBe(await button('Mix.'))
  expect((await button('Mix.')).getAttribute('aria-pressed')).toBe('true')
  expect(screen.queryByText('Batch size')).toBe(null)
  // The phone closed the page, and opens it again.
  await act(unmount)
  expect(release).toHaveBeenCalledOnce()
  open('#cook/buns')
  await screen.findByRole('heading', { name: 'Ingredients: double batch' })
  expect((await button(/^2 cups/)).getAttribute('aria-pressed')).toBe('true')
  expect((await button('Bake.')).getAttribute('aria-pressed')).toBe('false')
  await follow('Done cooking')
  await follow('Cook')
  expect((await button('Mix.')).getAttribute('aria-pressed')).toBe('false')
  vi.unstubAllGlobals()
})

test('cooking without a browser that keeps the screen on does not promise it', async () => {
  await add('Buns', '1 cup flour')
  open('#cook/buns')
  await screen.findByText('Tap a line when it is done.')
})

test('a recipe looked up while cooking leads back to the same batch', async () => {
  await add('Pesto', '1 cup basil')
  await add('Pasta', '1 cup flour\nor make Pesto')
  open('#recipe/pasta')
  await user.click(await screen.findByLabelText('2×'))
  await follow('Cook')
  await press(/^2 cups/)
  await follow('Pesto')
  await follow('Back to Pasta')
  await screen.findByRole('heading', { name: 'Ingredients: double batch' })
  expect((await button(/^2 cups/)).getAttribute('aria-pressed')).toBe('true')
})
