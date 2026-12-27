// Purpose: checks that editing a recipe's text keeps what belongs to its lines.
import { expect, test } from 'vitest'
import { leaveOut, noChoices, pick, reweigh } from '../src/engine/check.js'
import { checkBook, makeRecipe, reviseRecipe, typedText } from '../src/engine/recipe.js'

function recipe() {
  const book = makeRecipe({
    title: 'Buns',
    source: 'Aunt Jo',
    ingredients: 'For the dough:\n1 cup flour\n1 tsp salt\nFor the icing:\n1 cup lovely sugar',
    steps: 'Mix the dough well.\nBake for 20 minutes.',
  })
  const note = (on, text) => ({ id: text, recipeId: 'buns', on, kind: 'tip', text })
  book.notes = [note(book.ingredients[1].id, 'on salt'), note(book.steps[1].id, 'on baking'), note(null, 'on all'), note('top', 'on top')]
  return book
}
const edit = (book, change, options) => reviseRecipe(book, { ...typedText(book), ...change(typedText(book)) }, options)
const noteOn = (book, text) => book.notes.find((n) => n.text === text).on

test('saving without a change changes nothing', () => {
  const book = recipe()
  expect(edit(book, () => ({}))).toEqual(book)
})

test('text comes back as it was typed', () => {
  expect(typedText(recipe())).toMatchObject({
    source: 'Aunt Jo',
    ingredients: 'For the dough:\n1 cup flour\n1 tsp salt\nFor the icing:\n1 cup lovely sugar',
    steps: 'Mix the dough well.\nBake for 20 minutes.',
  })
})

test('checked lines keep their weight when other lines change', () => {
  const book = recipe()
  const choices = pick(noChoices, book.ingredients[1], 'table salt')
  book.ingredients[1] = reweigh(book.ingredients[1], { measures: 'us', choices })
  const next = edit(book, (t) => ({ ingredients: `1 egg\n${t.ingredients}`, title: 'Better buns' }))
  expect(next.recipes[0]).toMatchObject({ id: 'buns', title: 'Better buns' })
  expect(next.ingredients[2]).toEqual({ ...book.ingredients[1], order: 3 })
  expect(checkBook(next)).toEqual([])
})

test('a note stays with its line when the line is edited or moved', () => {
  const book = recipe()
  const next = edit(book, (t) => ({
    ingredients: t.ingredients.replace('1 tsp salt', '2 tsp salt'),
    steps: 'Bake for 25 minutes.\nMix the dough well.',
  }))
  expect(next.ingredients.find((i) => i.id === noteOn(next, 'on salt')).original).toBe('2 tsp salt')
  expect(next.steps.find((s) => s.id === noteOn(next, 'on baking')).text).toBe('Bake for 25 minutes.')
  expect(checkBook(next)).toEqual([])
})

test('a note whose line is gone moves to the whole recipe', () => {
  const next = edit(recipe(), (t) => ({ ingredients: t.ingredients.replace('1 tsp salt\n', '') }))
  expect(noteOn(next, 'on salt')).toBe(null)
  expect(noteOn(next, 'on top')).toBe('top')
  expect(next.notes).toHaveLength(4)
  expect(checkBook(next)).toEqual([])
})

test('two lines that read the same stay two lines', () => {
  const book = makeRecipe({ title: 'X', ingredients: '1 cup flour\n1 cup flour' })
  const next = edit(book, (t) => ({ ingredients: `${t.ingredients}\n1 cup flour` }))
  expect(new Set(next.ingredients.map((i) => i.id)).size).toBe(3)
})

test('another cup size weighs the lines again, but not those left out by hand', () => {
  const book = recipe()
  book.ingredients[1] = leaveOut(book.ingredients[1])
  const next = edit(book, () => ({ measures: 'metric' }))
  expect(Math.round(next.ingredients[0].grams)).toBe(127)
  expect(next.ingredients[1].reason).toBe('left as written')
})

test('a note does not jump to another ingredient, step or section', () => {
  const book = makeRecipe({
    title: 'X',
    ingredients: 'For the dough:\n1 cup sugar\nFor the icing:\n1 cup sugar\n1 tsp vanilla',
    steps: 'Bake at 350 for 30 minutes.',
  })
  const rows = [...book.ingredients, ...book.steps]
  book.notes = rows.map((row, i) => ({ id: `n${i}`, recipeId: 'x', on: row.id, kind: 'tip', text: `n${i}` }))
  const next = edit(book, () => ({ ingredients: 'For the icing:\n1 cup sugar\n1 tsp baking soda', steps: 'Chill for 30 minutes.' }))
  expect(next.notes.map((n) => n.on)).toEqual([null, book.ingredients[1].id, null, null])
})

test('a heading with nothing under it is kept', () => {
  const ingredients = 'For the cake:\nDry:\n1 cup flour\nTo serve:'
  const book = makeRecipe({ title: 'X', ingredients })
  expect(checkBook(book)).toEqual([])
  expect(typedText(book).ingredients).toBe(ingredients)
  expect(edit(book, () => ({}))).toEqual(book)
})

test.each([
  ['1 cup flour', '1 cup all-purpose flour'],
  ['1 cup butter', '1 cup unsalted butter, melted'],
])('a note stays when "%s" becomes "%s"', (before, after) => {
  const book = makeRecipe({ title: 'X', ingredients: before, steps: 'Bake.' })
  book.notes = [book.ingredients[0], book.steps[0]].map((row, i) => ({ id: `n${i}`, recipeId: 'x', on: row.id, kind: 'tip', text: 'Hm' }))
  expect(edit(book, () => ({ ingredients: after, steps: 'Bake until golden brown.' })).notes).toEqual(book.notes)
})

test('a heading repeated after an empty one comes back', () => {
  const ingredients = 'Dough:\n1 cup flour\nIcing:\nDough:\n1 egg'
  expect(typedText(makeRecipe({ title: 'X', ingredients })).ingredients).toBe(ingredients)
})
