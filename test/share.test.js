// Purpose: checks that a recipe comes out of a link as it went in.
import { deflateRawSync } from 'node:zlib'
import { expect, test } from 'vitest'
import { pack, unpack } from '../src/app/share.js'
import { makeRecipe, reviseRecipe, typedText } from '../src/engine/recipe.js'

const cake = () => {
  const book = makeRecipe(
    {
      title: 'Crème cake',
      source: 'Aunt Jo',
      ingredients: 'For the pan:\n1 tbsp butter\nCake:\n1 cup flour\n1 tsp salt',
      steps: 'Mix “gently” 🍰.\nBake.',
    },
    { choices: { picks: {}, own: [], salts: {} } },
  )
  const recipeId = book.recipes[0].id
  book.notes = [
    { id: 'n1', recipeId, on: book.ingredients[1].id, kind: 'tip', text: 'Sift it.' },
    { id: 'n2', recipeId, on: book.steps[1].id, kind: 'warning', text: 'Hot!' },
    { id: 'n3', recipeId, on: null, kind: 'story', text: 'A private story.' },
    { id: 'n4', recipeId, on: 'top', kind: 'tip', text: 'Read first.' },
  ]
  return book
}
const link = (data) => deflateRawSync(typeof data === 'string' ? data : JSON.stringify(data)).toString('base64url')
const plain = (rows) => rows.map(({ id, recipeId, ...row }) => row)

test('everything but ids arrives, weights and sections included', async () => {
  const book = cake()
  Object.assign(book.ingredients[1], { grams: 111, match: 'my flour (my own weight)' })
  const got = await unpack(await pack(book, { stories: true }), ['creme-cake'])
  expect(got.recipes).toEqual([{ ...book.recipes[0], id: 'creme-cake-2' }])
  expect(plain(got.ingredients)).toEqual(plain(book.ingredients))
  expect(plain(got.steps)).toEqual(plain(book.steps))
  expect(got.notes.map((n) => [n.text, n.on])).toEqual([
    ['Sift it.', got.ingredients[1].id],
    ['Hot!', got.steps[1].id],
    ['A private story.', null],
    ['Read first.', 'top'],
  ])
})

test('stories stay out unless they are asked for', async () => {
  const got = await unpack(await pack(cake()))
  expect(got.notes.map((n) => n.kind)).toEqual(['tip', 'warning', 'tip'])
})

test('a link holds only what an address may hold', async () => {
  expect(await pack(cake())).toMatch(/^[\w-]+$/)
})

test('a broken, foreign, newer or huge link is refused in plain words', async () => {
  const whole = await pack(cake())
  await expect(unpack(whole.slice(0, -20))).rejects.toThrow('not complete')
  await expect(unpack('%%%')).rejects.toThrow('not complete')
  await expect(unpack(link('x'.repeat(2_000_000)))).rejects.toThrow('not complete')
  await expect(unpack(link({ version: 99 }))).rejects.toThrow('newer')
  for (const data of [null, 7, { version: 1 }, { version: 1, recipe: { title: 5 }, ingredients: [], steps: [], notes: [] }])
    await expect(unpack(link(data))).rejects.toThrow('cannot be read')
})

test('a full stop or bracket behind the link does no harm', async () => {
  expect((await unpack(`${await pack(cake())}).`)).recipes[0].title).toBe('Crème cake')
})

test('a unit the app does not know is refused', async () => {
  const whole = { version: 1, recipe: cake().recipes[0], steps: [], notes: [] }
  const line = cake().ingredients[1]
  delete whole.recipe.id
  delete whole.recipe.photo
  for (const row of [
    { ...line, unit: 'banana' },
    { ...line, unit: 'constructor' },
    { ...line, unit: null, status: 'poured', grams: null },
  ]) {
    await expect(unpack(link({ ...whole, ingredients: plain([row]) }))).rejects.toThrow('cannot be read')
  }
  await unpack(link({ ...whole, ingredients: plain([line]) }))
})

test('a match made by the sender stays when the friend edits the amount', async () => {
  const sent = makeRecipe({ title: 'Cake', ingredients: '1 cup flour' }, { choices: { picks: { flour: 'almond flour' }, own: [] } })
  const got = await unpack(await pack(sent))
  const edited = reviseRecipe(got, { ...typedText(got), ingredients: '2 cups flour' })
  expect(edited.ingredients[0]).toMatchObject({ match: 'almond flour', grams: 192 })
})

test('a recipe that a friend could not open gets no link', async () => {
  const book = cake()
  book.ingredients[0].marks = [{ part: 'unit', start: 5, end: 2 }]
  await expect(pack(book)).rejects.toThrow('cannot be read')
})
