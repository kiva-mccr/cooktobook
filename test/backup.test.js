// Purpose: checks saving on the device, the copy file, and putting a copy back.
import 'fake-indexeddb/auto'
import { expect, test } from 'vitest'
import { makeCopy, mergeCopy, readCopy } from '../src/app/backup.js'
import { wholeBinder } from '../src/app/binder.js'
import { changedRecord, load, newRecord, save, wholeBook } from '../src/app/store.js'
import { addOwn, noChoices, pick } from '../src/engine/check.js'
import { checkBook, makeRecipe } from '../src/engine/recipe.js'

const record = (title, more) => newRecord(makeRecipe({ title, ingredients: '1 cup flour', ...more }))
const at = (r, changed) => ({ ...r, changed })
const copyOf = (records, choices = noChoices) => readCopy(makeCopy({ records, choices }))

test('recipes and choices come back as saved, and can be removed', async () => {
  expect(await load()).toEqual({ records: [], choices: noChoices })
  const [bread, soup] = [record('Bread'), record('Soup')]
  const choices = pick(noChoices, bread.book.ingredients[0], 'bread flour')
  await save({ records: [bread, soup], choices })
  expect((await load()).records).toHaveLength(2)
  await save({ gone: [soup.key] })
  expect(await load()).toEqual({ records: [bread], choices })
})

test('a copy opened on an empty device gives everything back', () => {
  const mine = { records: [record('Bread'), record('Soup')], choices: addOwn(noChoices, record('X').book.ingredients[0], 130) }
  const { records, choices, count } = mergeCopy(copyOf(mine.records, mine.choices), { records: [], choices: noChoices })
  expect({ records, choices }).toEqual(mine)
  expect(count).toEqual({ added: 2, updated: 0, kept: 0, unread: 0 })
})

test('of the same recipe, the latest change wins', () => {
  const old = at(record('Bread'), '2026-01-01T00:00:00.000Z')
  const newer = changedRecord(old, { ...old.book, recipes: [{ ...old.book.recipes[0], intro: 'New' }] })
  expect(mergeCopy(copyOf([newer]), { records: [old], choices: noChoices })).toMatchObject({ records: [newer], count: { updated: 1 } })
  expect(mergeCopy(copyOf([old]), { records: [newer], choices: noChoices })).toMatchObject({ records: [], count: { kept: 1 } })
  expect(mergeCopy(copyOf([old]), { records: [old], choices: noChoices }).count).toEqual({ added: 0, updated: 0, kept: 0, unread: 0 })
})

test('another recipe with the same name is added beside it, once', () => {
  const [mine, theirs] = [record('Bread'), record('Bread', { ingredients: '2 cups flour' })]
  const first = mergeCopy(copyOf([theirs]), { records: [mine], choices: noChoices })
  expect(first.records[0].book.recipes[0].id).toBe('bread-2')
  const both = [mine, ...first.records]
  expect(checkBook(wholeBook(both))).toEqual([])
  expect(mergeCopy(copyOf([theirs]), { records: both, choices: noChoices }).records).toEqual([])
})

test('the choices made here win over those in the copy', () => {
  const [line] = record('X').book.ingredients
  const { choices } = mergeCopy(copyOf([], pick(noChoices, line, 'cake flour')), { records: [], choices: pick(noChoices, line, 'bread flour') })
  expect(choices.picks.flour).toBe('bread flour')
})

test('other files and damaged copies are refused in plain words', () => {
  const good = JSON.parse(makeCopy({ records: [record('Bread')], choices: noChoices }))
  const refuse = (change) => expect(() => readCopy(JSON.stringify(change(structuredClone(good)))))
  expect(() => readCopy('hello')).toThrow('not a CookToBook copy')
  refuse(() => [1]).toThrow('not a CookToBook copy')
  refuse(() => null).toThrow('not a CookToBook copy')
  refuse((c) => ({ ...c, version: 2 })).toThrow('newer CookToBook')
  refuse((c) => (c.records[0].book.ingredients[0].grams = 'x', c)).toThrow('damaged')
  refuse((c) => (c.records[0].book = null, c)).toThrow('damaged')
  refuse((c) => (delete c.choices, c)).toThrow('damaged')
})

test('one unreadable recipe does not hold back the others', () => {
  const [good, bad] = [record('Bread'), record('Soup')]
  bad.book.ingredients[0].order = 'x'
  const copy = readCopy(makeCopy({ records: [good, bad, good], choices: noChoices }))
  expect(mergeCopy(copy, { records: [], choices: noChoices })).toMatchObject({ records: [good], count: { added: 1, unread: 2 } })
})

test('whatever can be typed can be opened again', () => {
  const odd = ['2-1 oz squares unsweetened chocolate', '8-1 oz slices cheese', '4-3 cups flour', '12-6 inch tortillas', '1 (0 oz) can beans', '3 cups flour (0 g)', '1/0 cup milk', '0 cups flour', '-1 cup flour', '1,5 cups flour', '½½ cup oil', '...', '()', ':', '🍞', '1 cup 1 cup 1 cup', 'For the top:']
  const records = odd.map((line, i) => record(`Odd ${i}`, { ingredients: line }))
  expect(copyOf(records).unread).toBe(0)
})

test('the printed binder goes along, and the latest one wins', () => {
  const records = [record('Bread')]
  const pages = wholeBinder(records, { style: 'editorial', paper: 'a4', notes: ['tip'] })
  const [old, newer] = ['2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z'].map((changed) => ({ now: pages, made: null, changed }))
  const copy = readCopy(makeCopy({ records, choices: noChoices, binder: newer }))
  expect(mergeCopy(copy, { records: [], choices: noChoices }).binder).toEqual(newer)
  expect(mergeCopy(copy, { records: [], choices: noChoices, binder: old }).binder).toEqual(newer)
  expect('binder' in mergeCopy(copy, { records: [], choices: noChoices, binder: newer })).toBe(false)
  expect('binder' in mergeCopy(copyOf(records), { records: [], choices: noChoices, binder: old })).toBe(false)
  const unprinted = { now: null, made: pages, changed: '2026-03-01T00:00:00.000Z' }
  expect(mergeCopy(copy, { records: [], choices: noChoices, binder: unprinted }).binder).toEqual(newer)
  const damaged = readCopy(makeCopy({ records, choices: noChoices, binder: { now: 5 } }))
  expect([damaged.records.length, damaged.binder]).toEqual([1, undefined])
})
