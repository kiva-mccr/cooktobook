// Purpose: checks which sheets are found to be out of date in a printed binder.
import { expect, test } from 'vitest'
import { binderChanges, wholeBinder } from '../src/app/binder.js'
import { changedRecord, newRecord, wholeBook } from '../src/app/store.js'
import { bookPages } from '../src/book/pages.js'
import { makeRecipe, reviseRecipe, typedText } from '../src/engine/recipe.js'

const look = { style: 'editorial', paper: 'a4', notes: ['tip'] }
const record = (title, category, more) =>
  newRecord(makeRecipe({ title, category, ingredients: '1 cup milk\n2 eggs', steps: 'Stir.', ...more }))
const edit = (r, change) => changedRecord(r, reviseRecipe(r.book, { ...typedText(r.book), ...change }))
const withNote = (r, note) => changedRecord(r, { ...r.book, notes: [{ id: 'n1', recipeId: r.book.recipes[0].id, on: null, ...note }] })
const brief = ({ print, out, contents, contentsOut, measuring, next }) => ({
  print: print.map((i) => i.title),
  out: out.map((i) => i.title),
  contents,
  contentsOut,
  measuring,
  indexes: next.indexes,
})

const [buns, rolls, soup] = [record('Buns', 'Breads'), record('Rolls', 'Breads'), record('Soup', 'Soups')]
const all = [buns, rolls, soup]
const now = wholeBinder(all, look)
const nothing = { print: [], out: [], contents: [], contentsOut: [], measuring: false, indexes: true }

test('nothing changed, nothing to print', () => {
  expect(brief(binderChanges(now, all))).toEqual(nothing)
  expect(brief(binderChanges(now, [soup, rolls, buns]))).toEqual(nothing)
  // Saved again, a note of a kind that is not printed, and new row ids.
  const again = { ...rolls, book: { ...rolls.book, ingredients: rolls.book.ingredients.map((i) => ({ ...i, id: `${i.id}x` })) } }
  expect(brief(binderChanges(now, [edit(buns, {}), again, withNote(soup, { kind: 'story', text: 'Mum’s' })]))).toEqual(nothing)
})

test('a new recipe asks for itself and its own contents sheet', () => {
  const changes = binderChanges(now, [...all, record('Loaf', 'Breads')])
  expect(brief(changes)).toEqual({ ...nothing, print: ['Loaf'], contents: ['Breads'], indexes: false })
  expect(changes.print[0].follows).toBe('Buns')
  expect(changes.only).toMatchObject({
    recipes: ['loaf'],
    contents: [{ name: 'Breads', titles: ['Buns', 'Loaf', 'Rolls'] }],
    measuring: [],
    index: [],
  })
  expect(brief(binderChanges(changes.next, all))).toMatchObject({ print: [], out: ['Loaf'], contents: ['Breads'] })
})

test('a changed recipe or note asks only for its own sheet', () => {
  for (const changed of [edit(buns, { ingredients: '2 cups milk\n2 eggs' }), withNote(buns, { kind: 'tip', text: 'Eat warm.' })]) {
    expect(brief(binderChanges(now, [changed, rolls, soup]))).toEqual({ ...nothing, print: ['Buns'], indexes: false })
  }
  const [milk, eggs] = buns.book.ingredients
  const on = withNote(buns, { kind: 'tip', text: 'Warm', on: milk.id })
  const moved = withNote(buns, { kind: 'tip', text: 'Warm', on: eggs.id })
  expect(brief(binderChanges(wholeBinder([on], look), [moved])).print).toEqual(['Buns'])
  const end = withNote(buns, { kind: 'tip', text: 'Warm' })
  const top = withNote(buns, { kind: 'tip', text: 'Warm', on: 'top' })
  expect(brief(binderChanges(wholeBinder([end], look), [top])).print).toEqual(['Buns'])
  expect(brief(binderChanges(wholeBinder([top], look), [top])).print).toEqual([])
})

test('a new name, a moved recipe and a deleted one', () => {
  expect(brief(binderChanges(now, [edit(buns, { title: 'Baps' }), rolls, soup]))).toMatchObject({ print: ['Baps'], contents: ['Breads'] })
  const moved = binderChanges(now, [buns, rolls, edit(soup, { category: 'Breads' })])
  expect(brief(moved)).toMatchObject({ print: ['Soup'], contents: ['Breads'], contentsOut: ['Soups'] })
  expect(moved.print[0]).toMatchObject({ was: { chapter: 'Soups' }, follows: 'Rolls' })
  expect(brief(binderChanges(now, [buns, rolls]))).toMatchObject({
    print: [],
    out: ['Soup'],
    contents: [],
    contentsOut: ['Soups'],
    indexes: false,
  })
  expect(brief(binderChanges(now, []))).toMatchObject({ out: ['Buns', 'Rolls', 'Soup'], contents: [] })
})

test('a recipe left for later stays on the list and out of the contents', () => {
  const [loaf, baps] = [record('Loaf', 'Breads'), edit(buns, { title: 'Baps' })]
  const records = [baps, rolls, soup, loaf]
  const { only, next } = binderChanges(now, records, { off: [loaf.key, baps.key], indexes: true })
  expect(only).toMatchObject({ recipes: [], contents: [] })
  expect(only.index).toHaveLength(3)
  expect(next.indexes).toBe(false)
  expect(brief(binderChanges(next, records)).print.sort()).toEqual(['Baps', 'Loaf'])
})

test('once the sheets are in, the binder is up to date', () => {
  const records = [edit(buns, { title: 'Baps' }), soup, record('Loaf', 'Breads', { measures: 'metric' })]
  const { next, measuring, only } = binderChanges(now, records, { indexes: true })
  expect([measuring, only.measuring.length]).toEqual([true, 3])
  expect(brief(binderChanges(next, records))).toEqual(nothing)
  expect(() => bookPages(wholeBook(records), { ...look, binding: 'binder', only })).not.toThrow()
})

test('a binder from before gets all its contents sheets', () => {
  const { contents, contentsOut, next } = binderChanges({ ...now, contents: false }, all)
  expect([contents, contentsOut, next.contents]).toEqual([['Breads', 'Soups'], [], true])
})

test('another cup size changes only the measuring sheet, if no line has a weight', () => {
  const dust = record('Dust', 'Breads', { ingredients: '1 cup unicorn dust' })
  const changes = binderChanges(wholeBinder([buns, dust], look), [buns, edit(dust, { measures: 'metric' })])
  expect(brief(changes)).toEqual({ ...nothing, measuring: true })
  expect(changes.next.sheets[dust.key].measures).toBe('metric')
})

test('a binder keeps the units it was printed in', () => {
  const records = [newRecord(makeRecipe({ title: 'Negroni', kind: 'drink', ingredients: '1 oz gin' }))]
  const look = { style: 'editorial', paper: 'a4', notes: [], sections: 'none' }
  const before = wholeBinder(records, look)
  expect(before.look).toEqual(look)
  expect(binderChanges(before, records)).toMatchObject({ print: [], measuring: false })
  const units = { food: 'both', drink: 'ml' }
  const ml = wholeBinder(records, { ...look, units })
  expect(ml.look.units).toEqual(units)
  expect(binderChanges(ml, records)).toMatchObject({ print: [], measuring: false, next: { look: { units } } })
  expect(Object.values(ml.sheets)[0].print).not.toBe(Object.values(before.sheets)[0].print)
})

test('a page with only the name is needed once for each chapter', () => {
  const named = wholeBinder(all, { ...look, sections: 'name' })
  const parts = (records) =>
    (({ contents, sections, sectionsOut, only }) => ({ contents, sections, sectionsOut, only: only.sections }))(
      binderChanges(named, records),
    )
  expect(parts([...all, record('Loaf', 'Breads')])).toEqual({ contents: ['Breads'], sections: [], sectionsOut: [], only: [] })
  expect(parts([buns, rolls, edit(soup, { category: 'Stews' })])).toEqual({
    contents: ['Stews'],
    sections: ['Stews'],
    sectionsOut: ['Soups'],
    only: ['Stews'],
  })
})

test('chapter pages with the recipes come with one list of contents at the front', () => {
  const listed = wholeBinder(all, { ...look, sections: 'list' })
  const records = [edit(soup, { category: '' }), rolls, buns, record('Loaf', 'Breads')]
  const { contents, contentsOut, sections, sectionsOut, only, next } = binderChanges(listed, records)
  expect({ contents, contentsOut, sections, sectionsOut }).toEqual({
    contents: ['Breads', 'Other recipes'],
    contentsOut: [],
    sections: ['Breads', 'Other recipes'],
    sectionsOut: ['Soups'],
  })
  expect(only.contents).toHaveLength(2)
  expect(binderChanges(next, records)).toMatchObject({ print: [], contents: [], sections: [], sectionsOut: [] })
  expect(binderChanges(listed, [])).toMatchObject({ contents: [], contentsOut: [''], sectionsOut: ['Breads', 'Soups'] })
})

test('the one list names every chapter, in the order of the binder', () => {
  const listed = wholeBinder([...all, record('Zest', '')], { ...look, sections: 'list' })
  const namesOf = ({ only }) => only.contents.map((c) => c.name)
  // Buns was the first sheet, and its new chapter must not come first because of that.
  const records = [edit(buns, { category: 'Pies' }), rolls, soup, record('Zest', '')]
  const { only, next, sections } = binderChanges(listed, records)
  expect(only.contents.map((c) => c.name)).toEqual(['Breads', 'Soups', 'Pies', 'Other recipes'])
  expect(sections).toEqual(['Breads', 'Pies'])
  expect(only.sections).toEqual(sections)
  expect(namesOf(binderChanges(next, [...records, record('Ale', 'Drinks')]))).toEqual([
    'Breads',
    'Soups',
    'Pies',
    'Drinks',
    'Other recipes',
  ])
})

test('a binder printed before that list existed is offered it once, and nothing else', () => {
  const { front, ...old } = wholeBinder(all, { ...look, sections: 'list' })
  expect(front).toBe(true)
  const { next, ...changes } = binderChanges(old, all)
  expect(changes).toMatchObject({ print: [], contents: ['Breads', 'Soups'], sections: [], sectionsOut: [], only: { sections: [] } })
  expect(binderChanges(next, all).contents).toEqual([])
  // Without chapters the contents were at the front already.
  const plain = [record('Zest', '')]
  const { front: _, ...same } = wholeBinder(plain, { ...look, sections: 'list' })
  expect(binderChanges(same, plain).contents).toEqual([])
})

test('a binder from before there were section pages has none', () => {
  const { sections, ...before } = now.look
  expect(sections).toBe('none')
  expect(binderChanges({ ...now, look: before }, [...all, record('Pie', 'Pies')])).toMatchObject({
    contents: ['Pies'],
    sections: [],
    sectionsOut: [],
  })
})

test('lines to write on are part of how the binder looks, and binders without them stay as they were', () => {
  const look = { style: 'editorial', paper: 'a4', notes: [], sections: 'none' }
  const plain = wholeBinder(all, { ...look, lines: false })
  expect(plain.look).toEqual(look)
  const lined = wholeBinder(all, { ...look, lines: true })
  expect(lined.look.lines).toBe(true)
  expect(binderChanges(lined, all).print).toEqual([])
})
