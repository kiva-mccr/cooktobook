// Purpose: the "Save a copy" file, and putting such a file back.
//
// Rules and pitfalls:
// - Opening a copy never loses anything newer: of the same recipe the latest
//   change wins, and a different recipe with the same name is added beside it.
// - The books and what is in their binders go along; the latest change wins. If
//   that part is damaged it is left out, and the recipes still open.
// - Everyone's first book has the same id, so a copy from someone else must not
//   rename yours.
// - Version 1 had one book, with its binder in `binder`. It must still open.
// - The file comes from outside, so it is checked before anything is saved.
import * as v from 'valibot'
import { Binder } from './binder.js'
import { all, first, usualName } from './books.js'
import { checkBook, freeId } from '../engine/recipe.js'

const version = 2
const filled = v.pipe(v.string(), v.nonEmpty())
const Copy = v.object({
  app: v.literal('CookToBook'),
  version: v.number(),
  records: v.array(v.strictObject({ key: filled, changed: v.pipe(v.string(), v.isoTimestamp()), books: v.optional(v.array(filled)), book: v.any() })),
  books: v.fallback(v.optional(v.array(v.strictObject({ id: filled, name: filled, changed: v.pipe(v.string(), v.isoTimestamp()) })), []), []),
  binder: v.fallback(v.optional(Binder), undefined),
  binders: v.fallback(v.optional(v.record(v.string(), v.fallback(v.optional(Binder), undefined)), {}), {}),
  choices: v.strictObject({
    picks: v.record(v.string(), v.string()),
    own: v.array(v.strictObject({ names: v.tuple([filled]), grams: v.pipe(v.number(), v.finite(), v.gtValue(0)), amount: v.literal(1), unit: v.literal('cup'), liquid: v.literal(true) })),
  }),
})

export const makeCopy = ({ records, choices, books, binders }) => JSON.stringify({ app: 'CookToBook', version, records, choices, books, binders }, null, 1)

export function readCopy(text) {
  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('This file is not a CookToBook copy.')
  }
  if (data?.app !== 'CookToBook') throw new Error('This file is not a CookToBook copy.')
  if (data.version > version) throw new Error('This copy was saved by a newer CookToBook. Reload the page and try again.')
  const { success, output } = v.safeParse(Copy, data)
  // One recipe that cannot be read never holds back the others.
  const seen = new Set()
  const good = success ? output.records.filter(({ key, book }) => !seen.has(key) && seen.add(key) && !checkBook(book).length && book.recipes.length === 1) : []
  if (!success || (output.records.length && !good.length)) throw new Error('This copy is damaged, so nothing was changed.')
  const { binder, ...rest } = output
  return { ...rest, binders: { ...(binder && { [first]: binder }), ...output.binders }, records: good, unread: output.records.length - good.length }
}

export function rename(record, id) {
  const { recipes, ...rest } = record.book
  const book = { recipes: [{ ...recipes[0], id }] }
  for (const list in rest) book[list] = rest[list].map((row) => ({ ...row, recipeId: id }))
  return { ...record, book }
}

/** What opening the copy would change: records to save, and the counts to tell. */
export function mergeCopy(copy, { records, choices, books, binders = {} }) {
  const mine = new Map(records.map((record) => [record.key, record]))
  const taken = records.map((record) => record.book.recipes[0].id)
  const changes = []
  const count = { added: 0, updated: 0, kept: 0, unread: copy.unread }
  for (const record of copy.records) {
    const own = mine.get(record.key)
    if (!own) {
      const id = freeId(record.book.recipes[0].id, taken)
      taken.push(id)
      changes.push(rename(record, id))
      count.added++
    } else if (Date.parse(record.changed) > Date.parse(own.changed)) {
      changes.push(rename(record, own.book.recipes[0].id))
      count.updated++
    } else if (record.changed !== own.changed) count.kept++
  }
  const names = new Set(choices.own.map((entry) => entry.names[0]))
  const shelf = [...books]
  for (const book of copy.books) {
    const at = shelf.findIndex((b) => b.id === book.id)
    if (at < 0) shelf.push(book)
    else if (book.id === first ? shelf[at].name === usualName : Date.parse(book.changed) > Date.parse(shelf[at].changed)) shelf[at] = book
  }
  const newShelf = JSON.stringify(shelf.map((b) => [b.id, b.name])) !== JSON.stringify(books.map((b) => [b.id, b.name]))
  const newer = Object.entries(copy.binders).filter(([id, theirs]) => {
    const known = id === all.id || shelf.some((b) => b.id === id)
    return known && theirs?.now && (!binders[id]?.now || Date.parse(theirs.changed) > Date.parse(binders[id].changed))
  })
  return {
    records: changes,
    ...(newShelf && { books: shelf }),
    ...(newer.length && { binders: Object.fromEntries(newer) }),
    choices: { picks: { ...copy.choices.picks, ...choices.picks }, own: [...choices.own, ...copy.choices.own.filter((entry) => !names.has(entry.names[0]))] },
    count,
  }
}
