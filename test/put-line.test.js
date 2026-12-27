// Purpose: checks what changing one line does to a recipe.
import { expect, test } from 'vitest'
import { checkBook, dropLine, makeRecipe, putHeading, putLine, typedText } from '../src/engine/recipe.js'

const recipe = (ingredients, steps = '') => makeRecipe({ title: 'Bread', ingredients, steps })
const said = (book) => (expect(checkBook(book)).toEqual([]), typedText(book).ingredients)

test('only the changed line is read again', () => {
  const book = recipe('For the dough:\n1 cup flour\nor 1 cup rye flour\n2 eggs')
  const [flour, , eggs] = book.ingredients
  const next = putLine(book, { list: 'ingredients', id: flour.id, text: '2 cups flour' })
  expect(said(next)).toBe('For the dough:\n2 cups flour\nor 1 cup rye flour\n2 eggs')
  expect(next.ingredients[0]).toMatchObject({ id: flour.id, grams: 240, section: 'For the dough' })
  expect(next.ingredients[2]).toEqual(eggs)
})

test('more lines in one become lines after it, in the same section', () => {
  const book = recipe('For the dough:\n1 cup flour\nor 1 cup rye flour\nFor the top:\n2 eggs', 'Mix.\nBake.')
  const next = putLine(book, { list: 'ingredients', id: book.ingredients[0].id, text: '1 cup flour\n1 cup milk' })
  expect(said(next)).toBe('For the dough:\n1 cup flour\nor 1 cup rye flour\n1 cup milk\nFor the top:\n2 eggs')
  const steps = putLine(book, { list: 'steps', id: book.steps[0].id, text: 'Mix.\nRest.' }).steps
  expect(steps.map((s) => [s.order, s.text])).toEqual([
    [1, 'Mix.'],
    [2, 'Rest.'],
    [3, 'Bake.'],
  ])
})

test('a new line goes under the last heading, also when that had no lines yet', () => {
  const book = recipe('1 cup flour\nFor the top:')
  expect(said(putLine(book, { list: 'ingredients', text: '2 eggs' }))).toBe('1 cup flour\nFor the top:\n2 eggs')
  expect(putLine(book, { list: 'ingredients', text: '2 eggs' }).ingredients).toHaveLength(2)
  expect(said(putLine(recipe('For the dough:\n1 cup flour'), { list: 'ingredients', text: 'For the top:\n2 eggs' }))).toBe(
    'For the dough:\n1 cup flour\nFor the top:\n2 eggs',
  )
  expect(said(putLine(recipe(''), { list: 'ingredients', text: '2 eggs' }))).toBe('2 eggs')
})

test('a line without words is no line, and gets no notes', () => {
  const book = recipe('1 cup flour', 'Mix.')
  for (const list of ['ingredients', 'steps'])
    expect(putLine(book, { list, text: ' \n ', notes: [{ id: 'n', kind: 'tip', text: 'Lost' }] })).toEqual(book)
})

test('a note without text is removed, and a whole one stays where it is', () => {
  const book = { ...recipe('1 cup flour'), notes: [{ id: 'a', recipeId: 'bread', on: 'top', kind: 'tip', text: 'A' }] }
  expect(putLine(book, { notes: [{ id: 'a', kind: 'story', text: 'B' }] }).notes).toEqual([
    { id: 'a', recipeId: 'bread', on: 'top', kind: 'story', text: 'B' },
  ])
  expect(putLine(book, { notes: [{ id: 'a', kind: 'tip', text: 'A', on: null }] }).notes[0].on).toBe(null)
  expect(putLine(book, { notes: [{ id: 'a', kind: 'tip', text: ' ' }] }).notes).toEqual([])
})

test('dropping a line takes its swaps along', () => {
  const book = recipe('1 cup flour\nor 1 cup rye flour\n2 eggs')
  expect(said(dropLine(book, 'ingredients', book.ingredients[0].id))).toBe('2 eggs')
})

test('a heading is renamed or removed for all its lines', () => {
  const book = recipe('For the dough:\n1 cup flour\n1 cup milk\nFor the top:\n2 eggs')
  const [{ id }] = book.ingredients
  expect(said(putHeading(book, id, ' For the base: '))).toBe('For the base:\n1 cup flour\n1 cup milk\nFor the top:\n2 eggs')
  expect(said(putHeading(book, id, ''))).toBe('1 cup flour\n1 cup milk\nFor the top:\n2 eggs')
})

test('two headings in a row both stay', () => {
  let book = recipe('1 cup flour')
  for (const text of ['Dough:', 'Filling:', '1 cup sugar']) book = putLine(book, { list: 'ingredients', text })
  expect(said(book)).toBe('1 cup flour\nDough:\nFilling:\n1 cup sugar')
})

test('an “or” line belongs to the line above it', () => {
  const book = recipe('1 cup flour\n2 eggs')
  const more = putLine(book, { list: 'ingredients', id: book.ingredients[0].id, text: '1 cup flour\nor 1 cup rye flour' })
  expect(more.ingredients.map((r) => r.swap)).toEqual([undefined, 'or', undefined])
  expect(said(putLine(book, { list: 'ingredients', text: 'or 1 cup applesauce' }))).toBe('1 cup flour\n2 eggs\nor 1 cup applesauce')
  expect(putLine(book, { list: 'ingredients', text: 'or 1 cup applesauce' }).ingredients[2].swap).toBe('or')
  expect(checkBook(putLine(recipe(''), { list: 'ingredients', text: 'or 1 cup applesauce' }))).toEqual([])
})
