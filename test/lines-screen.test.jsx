// @vitest-environment jsdom
// Purpose: edits a recipe line by line, the way a person does.
//
// Rules and pitfalls: see app.test.jsx. cleanup() stands for closing the page:
// it does not go through Back, so what is open is not saved but waits.
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../src/app/app.jsx'
import * as store from '../src/app/store.js'
import { noChoices } from '../src/engine/check.js'
import { checkBook, makeRecipe, typedText } from '../src/engine/recipe.js'

const user = userEvent.setup()
const { load, newRecord, save } = store
// Grams are written with a space that does not break.
const said = (name) => (is) => (typeof name === 'string' ? is.replace(/\s+/g, ' ') === name : name.test(is.replace(/\s+/g, ' ')))
const button = (name) => screen.findByRole('button', { name: said(name) })
const press = async (name) => user.click(await button(name))
const follow = async (name) => user.click(await screen.findByRole('link', { name }))
const type = async (label, text) => fireEvent.input(await screen.findByLabelText(label), { target: { value: text } })
const add = async (title, ingredients, { notes = [], ...more } = {}) => {
  const record = newRecord(makeRecipe({ title, ingredients, ...more }))
  record.book.notes = notes.map((note, i) => ({ id: `n${i}`, recipeId: record.book.recipes[0].id, kind: 'tip', on: null, ...note }))
  await save({ records: [record] })
  return record
}
const open = (hash) => {
  location.hash = hash
  return render(<App />)
}
const book = async (title = 'Bread') => (await load()).records.find((r) => r.book.recipes[0].title === title).book
const text = async (title) => typedText(await book(title)).ingredients
const saved = (wanted) => waitFor(async () => expect(await text()).toBe(wanted))
async function elsewhere(change) {
  await change()
  const tab = new BroadcastChannel('cooktobook')
  tab.postMessage('saved')
  await new Promise((done) => setTimeout(done, 50))
  tab.close()
}

beforeEach(async () => {
  vi.stubGlobal('scrollTo', () => {})
  localStorage.clear()
  await save({ gone: (await load()).records.map((r) => r.key), choices: noChoices })
})
afterEach(async () => {
  expect((await load()).records.flatMap((r) => checkBook(r.book))).toEqual([])
  await act(cleanup)
  vi.restoreAllMocks()
})

test('one Edit button leads to every line, and says how many wait for a weight', async () => {
  await add('Bread', '1 cup flour\n1 tsp salt', { steps: 'Bake.' })
  open('#recipe/bread')
  await screen.findByRole('link', { name: 'Edit 1' })
  expect(document.querySelector('.two u')).toBe(null)
  expect(screen.queryByRole('button', { name: /flour/ })).toBe(null)
  await follow('Edit 1')
  const flour = await button('1 cup 120 g flour')
  expect([...flour.querySelectorAll('u')].map((u) => [u.className, u.textContent])).toEqual([
    ['quantity', '1'],
    ['unit', 'cup'],
    ['ingredient', 'flour'],
  ])
  await press('1 tsp salt Which weight?')
  await press('Table')
  await press('Save')
  await button('1 tsp 6 g salt')
  await press('Done')
  await screen.findByRole('link', { name: 'Edit' })
})

test('the words, the weight, a swap and a note of a line are saved together', async () => {
  const record = await add('Bread', '1 cup flour\n2 eggs')
  open('#lines/bread')
  await press(/flour$/)
  await type('Ingredient', '2 cups bread flour')
  await screen.findByText('240 g')
  await press('Add a swap')
  await type('Use instead', '2 cups whole wheat flour')
  await press('Add a note')
  await type('Note', ' Sift it. ')
  await user.click(screen.getByLabelText('Warning'))
  await press('Save')
  await saved('2 cups bread flour\nor 2 cups whole wheat flour\n2 eggs')
  const now = await book()
  expect(now.ingredients[0].id).toBe(record.book.ingredients[0].id)
  expect(now.notes).toMatchObject([{ kind: 'warning', text: 'Sift it.', on: record.book.ingredients[0].id }])
  await press('Undo')
  await saved('1 cup flour\n2 eggs')
  expect((await book()).notes).toEqual([])
})

test('going on to another line, Done and Back all save what is open, and Cancel does not', async () => {
  await add('Bread', '1 cup flour\n2 eggs', { steps: 'Bake.' })
  open('#lines/bread')
  await press(/flour$/)
  await type('Ingredient', '2 cups flour')
  await press('2 eggs')
  await saved('2 cups flour\n2 eggs')
  await screen.findByDisplayValue('2 eggs')
  await type('Ingredient', '3 eggs')
  await press('Done')
  await saved('2 cups flour\n3 eggs')
  await follow('Edit')
  await press('Bake.')
  await type('Step', 'Bake well.')
  await follow('Back to Bread')
  await screen.findByText('Bake well.')
  await follow('Edit')
  await press('3 eggs')
  await type('Ingredient', '9 eggs')
  await press('Cancel')
  await button('3 eggs')
  await press('Done')
  expect(await text()).toBe('2 cups flour\n3 eggs')
})

test('what is half typed survives closing the page', async () => {
  await add('Bread', '1 cup flour', { steps: 'Bake.' })
  open('#lines/bread')
  await press('Bake.')
  await press('Add a note')
  await type('Note', 'It is')
  await act(cleanup)
  expect((await book()).notes).toEqual([])
  open('#lines/bread')
  expect((await screen.findByLabelText('Note')).value).toBe('It is')
  await press('Save')
  await button(/^Bake\. ?Tip It is$/)
})

test('lines are added at the end, and removed', async () => {
  await add('Bread', '', { steps: 'Mix.' })
  open('#lines/bread')
  await press('+ Add an ingredient')
  expect((await button('Save')).disabled).toBe(true)
  await type('Ingredient', 'For the icing:\n1 cup milk\nor 1 cup buttermilk\n2 eggs')
  await press('Save')
  await saved('For the icing:\n1 cup milk\nor 1 cup buttermilk\n2 eggs')
  await press('+ Add an ingredient')
  await user.type(await screen.findByLabelText('Ingredient'), '3 plums{Enter}')
  await saved('For the icing:\n1 cup milk\nor 1 cup buttermilk\n2 eggs\n3 plums')
  await press(/^1 cup 244 g milk/)
  await press('Remove line')
  await saved('For the icing:\n2 eggs\n3 plums')
  await press('+ Add a step')
  await type('Step', 'Bake.\nServe.')
  await press('Save')
  await button('Serve.')
  expect((await book()).steps.map((s) => s.text)).toEqual(['Mix.', 'Bake.', 'Serve.'])
})

test('a removed line leaves its notes at the end, and Undo puts all of it back', async () => {
  const { book: old } = await add('Bread', '1 cup flour\n2 eggs')
  await save({
    records: [
      {
        ...(await load()).records[0],
        book: { ...old, notes: [{ id: 'n', recipeId: 'bread', on: old.ingredients[1].id, kind: 'tip', text: 'Large.' }] },
      },
    ],
  })
  open('#lines/bread')
  await press(/^2 eggs/)
  await press('Remove line')
  await screen.findByText(/1 note moved to the end/)
  expect((await book()).notes[0].on).toBe(null)
  await press('Undo')
  await saved('1 cup flour\n2 eggs')
  expect((await book()).notes[0].on).toBe(old.ingredients[1].id)
})

test('the title and the facts are changed in one place', async () => {
  await add('Bread', '1 cup flour\n1 tsp salt', { steps: 'Bake.' })
  const { ingredients, steps } = await book()
  open('#lines/bread')
  await press('Change the title and the facts')
  await type('Title', '')
  await screen.findByText('Give the recipe a title.')
  await type('Title', 'Loaf')
  await type('Makes', '2 loaves')
  await press('Save')
  await screen.findByRole('heading', { name: 'Loaf' })
  const now = await book('Loaf')
  expect(now.recipes[0]).toMatchObject({ id: 'bread', yield: '2 loaves' })
  expect([now.ingredients, now.steps]).toEqual([ingredients, steps])
})

test('a heading gets another name', async () => {
  await add('Bread', 'For the icing:\n1 cup milk\n2 eggs\nFor the top:\n3 plums')
  open('#lines/bread')
  await press('For the icing')
  await type('Heading', 'For the glaze:')
  await press('Save')
  await saved('For the glaze:\n1 cup milk\n2 eggs\nFor the top:\n3 plums')
})

test('a note about the whole recipe goes at the end, or to the top', async () => {
  await add('Bread', '1 cup flour')
  open('#lines/bread')
  await press('Add a note about the whole recipe')
  await type('Note', 'From Grandpa.')
  await press('Save')
  await press(/From Grandpa\.$/)
  await user.click(screen.getByLabelText('At the top'))
  await press('Save')
  await button('Add a note about the whole recipe')
  expect((await book()).notes).toMatchObject([{ on: 'top', text: 'From Grandpa.' }])
  await press(/From Grandpa\.$/)
  await press('Remove note')
  await press('Save')
  await waitFor(async () => expect((await book()).notes).toEqual([]))
})

test('only what was changed here replaces what another tab saved', async () => {
  const record = await add('Bread', '1 cup flour\nor 1 cup rye flour\n2 eggs', { notes: [{ on: 'top', text: 'Old' }] })
  open('#lines/bread')
  await press(/^1 cup 120 g flour/)
  await press('Add a note')
  await type('Note', 'Mine')
  const theirs = { ...makeRecipe({ title: 'Bread', ingredients: '3 cups flour\nor 3 cups milk\n4 eggs' }) }
  theirs.ingredients = theirs.ingredients.map((row, i) => ({ ...row, id: record.book.ingredients[i].id }))
  await elsewhere(() => save({ records: [{ ...record, book: { ...theirs, notes: [{ ...record.book.notes[0], on: null }] } }] }))
  await press('Save')
  await waitFor(async () => expect((await book()).notes).toHaveLength(2))
  expect(await text()).toBe('3 cups flour\nor 3 cups milk\n4 eggs')
  expect((await book()).notes.map((n) => [n.on, n.text])).toEqual([
    [null, 'Old'],
    [record.book.ingredients[0].id, 'Mine'],
  ])
})

test('a line removed in another tab can still be saved', async () => {
  const record = await add('Bread', '1 cup flour\n2 eggs')
  open('#lines/bread')
  await press('2 eggs')
  await press('Add a note')
  await type('Note', 'Large.')
  await elsewhere(() => save({ records: [{ ...record, book: { ...record.book, ingredients: record.book.ingredients.slice(0, 1) } }] }))
  await screen.findByText(/removed in the meantime/)
  expect(screen.getByLabelText('Note').value).toBe('Large.')
  await press('Save')
  await saved('1 cup flour\n2 eggs')
  const now = await book()
  expect(now.notes[0].on).toBe(now.ingredients[1].id)
})

test('a match picked here counts for other recipes, a salt only for this one', async () => {
  await add('Soup', '2 cups strong flour\n2 tsp salt')
  await add('Bread', '1 cup strong flour\n1 tsp salt\n2 tsp salt')
  open('#lines/bread')
  await press(/^1 cup strong flour/)
  await press('Use “bread flour”')
  await press('Save')
  await screen.findByText(/1 line in other recipes got a weight too/)
  await press(/^1 tsp salt/)
  await press('Table')
  await press('Save')
  await button('2 tsp 12 g salt')
  expect((await book('Soup')).ingredients.map((l) => l.grams)).toEqual([240, null])
  expect((await load()).choices.picks).toEqual({ 'strong flour': 'bread flour' })
})

test('a swap waiting for a weight is answered beside its line', async () => {
  await add('Bread', '1 cup flour\nor 1 cup rye flour + 1 tsp salt')
  open('#lines/bread')
  await press(/Which weight/)
  await press('Table')
  await press('Save')
  await button(/1 tsp 6 g salt$/)
  await saved('1 cup flour\nor 1 cup rye flour + 1 tsp salt')
})

test('only a match someone picked is called their choice', async () => {
  await add('Bread', '1 cup flour')
  open('#lines/bread')
  await press(/flour$/)
  expect((await screen.findByText(/^all-purpose flour, 120 g per cup/)).textContent).not.toContain('your choice')
})

test('a corrected part and brand are kept, and the brand is remembered', async () => {
  await add('Bread', '1 cup acme flour')
  open('#lines/bread')
  await press(/acme/)
  await press('acme, ingredient')
  await press('brand')
  await press('Save')
  await screen.findByText('Saved on this device.')
  expect((await book()).ingredients[0]).toMatchObject({ brand: 'acme', ingredient: 'flour' })
  expect((await load()).choices.brands).toEqual({ acme: true })
})

test('a save that fails keeps the line open with what was typed', async () => {
  await add('Bread', '1 cup flour')
  open('#lines/bread')
  await press(/flour$/)
  await type('Ingredient', '2 cups flour')
  const broken = vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(() => {
    throw new Error('full')
  })
  await press('Done')
  await screen.findByText(/could not be saved/)
  expect(screen.getByLabelText('Ingredient').value).toBe('2 cups flour')
  broken.mockRestore()
  await press('Done')
  await saved('2 cups flour')
})

test('a swap or note can be started before the line has words, and is not lost', async () => {
  await add('Bread', '1 cup flour')
  open('#lines/bread')
  await press('+ Add an ingredient')
  await press('Add a swap')
  await press('Add a note')
  await type('Note', 'Large.')
  await press('Done')
  await screen.findByText(/Write the ingredient here first/)
  await follow('Back to Bread')
  await follow('Edit')
  expect((await screen.findByLabelText('Note')).value).toBe('Large.')
  await type('Ingredient', '2 eggs')
  await press('Done')
  await saved('1 cup flour\n2 eggs')
  expect((await book()).notes).toMatchObject([{ text: 'Large.' }])
})

test('text that was half typed gets the changes made to single lines', async () => {
  await add('Bread', '1 cup flour\n2 eggs')
  open('#edit/bread')
  await type(/^Ingredients/, '1 cup flour\n2 eggs\n3 plums')
  await follow('Back to Bread')
  await follow('Edit')
  await press(/flour$/)
  await type('Ingredient', '5 cups flour')
  await press('Edit as text')
  expect((await screen.findByLabelText(/^Ingredients/)).value).toBe('5 cups flour\n2 eggs\n3 plums')
  await press('Next: check the weights')
  await press('Save recipe')
  await screen.findByText('Saved on this device.')
  expect(await text()).toBe('5 cups flour\n2 eggs\n3 plums')
})

test('Undo while the same line is open again does not double its swap', async () => {
  await add('Bread', '1 cup buttermilk\nor 1 cup milk + 1 tbsp lemon juice')
  open('#lines/bread')
  await press(/buttermilk/)
  await type('Use instead', '1 cup whole milk\n1 tbsp lemon juice')
  await press('Save')
  await press(/^1 cup 245 g buttermilk/)
  await press('Undo')
  await saved('1 cup buttermilk\nor 1 cup milk + 1 tbsp lemon juice')
  await type('Use instead', '1 cup skim milk\n1 tbsp lemon juice')
  await press('Save')
  await saved('1 cup buttermilk\nor 1 cup skim milk + 1 tbsp lemon juice')
})

test('Undo takes back only the match that was picked here', async () => {
  await add('Bread', '1 cup strong flour')
  open('#lines/bread')
  await press(/strong flour/)
  await press('Use “bread flour”')
  await press('Save')
  await screen.findByText('Saved on this device.')
  await save({ choices: { ...(await load()).choices, picks: { ...(await load()).choices.picks, spelt: 'whole wheat flour' } } })
  await press('Undo')
  await button(/Which weight/)
  expect((await load()).choices.picks).toEqual({ spelt: 'whole wheat flour' })
})

test('a match picked here is weighed with the cups the recipe has by then', async () => {
  const record = await add('Bread', '1 cup strong flour')
  open('#lines/bread')
  await press(/strong flour/)
  await press('Use “bread flour”')
  const metric = { ...record.book, recipes: [{ ...record.book.recipes[0], measures: 'metric' }] }
  await elsewhere(() => save({ records: [{ ...record, book: metric }] }))
  await press('Add a note')
  await type('Note', 'Sift it.')
  await press('Save')
  await waitFor(async () => expect((await book()).ingredients[0].grams).toBeGreaterThan(121))
})

test('the next line opens with the weights that were just filled in', async () => {
  await add('Bread', '1 cup strong flour\n2 eggs\nor 2 cups strong flour')
  open('#lines/bread')
  await press(/^1 cup strong flour/)
  await press('Use “bread flour”')
  await press(/^2 eggs/)
  await screen.findByDisplayValue('2 cups strong flour')
  expect(screen.queryByRole('button', { name: 'Use “bread flour”' })).toBe(null)
})

test('what another tab is typing is left alone', async () => {
  const { key } = await add('Bread', '1 cup flour')
  open('#lines/bread')
  await button('+ Add an ingredient')
  const theirs = JSON.stringify({ list: 'ingredients', text: '2 eg', swaps: [], notes: [], touched: true, said: true })
  localStorage.setItem(`typing line ${key}`, theirs)
  await follow('Back to Bread')
  await screen.findByText('Batch size')
  expect(await text()).toBe('1 cup flour')
  expect(localStorage.getItem(`typing line ${key}`)).toBe(theirs)
})

test('typing goes on when the recipe is deleted in another tab', async () => {
  const { key } = await add('Bread', '1 cup flour')
  open('#lines/bread')
  await press(/flour$/)
  await type('Ingredient', '2 cups flour')
  await elsewhere(() => save({ gone: [key] }))
  await press('Save')
  await saved('2 cups flour')
  await press(/flour$/)
  await type('Ingredient', '3 cups flour')
  await elsewhere(() => save({ gone: [key] }))
  await follow('Back to Bread')
  await saved('3 cups flour')
})

test('a heading that just got its first line does not open as an empty line', async () => {
  await add('Bread', '1 cup flour\nFor the top:')
  open('#lines/bread')
  await press('+ Add an ingredient')
  await type('Ingredient', '2 eggs')
  await press('For the top:')
  await saved('1 cup flour\nFor the top:\n2 eggs')
  expect(screen.queryByText(/removed in the meantime/)).toBe(null)
})

test('there is no Undo left once the whole text is open', async () => {
  await add('Bread', '1 cup flour')
  open('#lines/bread')
  await press(/flour$/)
  await type('Ingredient', '5 cups flour')
  await press('Edit as text')
  expect((await screen.findByLabelText(/^Ingredients/)).value).toBe('5 cups flour')
  expect(screen.queryByRole('button', { name: 'Undo' })).toBe(null)
})

test('the keyboard stays near a removed line, and the title stays a heading', async () => {
  await add('Bread', '1 cup flour\n2 eggs')
  open('#lines/bread')
  await screen.findByRole('heading', { name: 'Bread' })
  await press('2 eggs')
  await press('Remove line')
  await saved('1 cup flour')
  await waitFor(() => expect(document.activeElement.textContent).toBe('+ Add an ingredient'))
})

test('a line opens with the keyboard in its field, and Undo leaves it on the page', async () => {
  await add('Bread', '1 cup flour\n1 cup milk')
  open('#lines/bread')
  // Browsers refuse the focus there, which jsdom does not.
  const { focus } = HTMLElement.prototype
  vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (...how) {
    if (!this.closest('[inert]')) focus.apply(this, how)
  })
  await press(/flour$/)
  await waitFor(() => expect(document.activeElement.value).toBe('1 cup flour'))
  await press(/milk$/)
  await waitFor(() => expect(document.activeElement.value).toBe('1 cup milk'))
  await type('Ingredient', '2 cups milk')
  await press('Save')
  await saved('1 cup flour\n2 cups milk')
  await press('Undo')
  await saved('1 cup flour\n1 cup milk')
  expect(document.activeElement.tagName).toBe('MAIN')
})
