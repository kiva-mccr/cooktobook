// Purpose: the "Save a backup" file, and putting such a file back.
//
// Rules and pitfalls:
// - Opening a copy never loses anything newer: of the same recipe the latest
//   change wins, and a different recipe with the same name is added beside it.
// - The books and what is in their binders go along; the latest change wins. If
//   that part is damaged it is left out, and the recipes still open.
// - Which books a recipe is in has its own date. A copy says nothing about books
//   it does not know, so the recipe stays in those.
// - Everyone's first book has the same id, so a copy from someone else must not
//   rename yours.
// - Version 1 had one book, with its binder in `binder`. It must still open.
// - Version 3 added brands, and version 4 notes at the top of a recipe.
//   Version 5 added book styles with their fonts (as base64), and version 6 swaps.
//   Raise the version when an older app would lose or refuse something new.
//   Version 7 added friends. The books that friends can see are left out: an old
//   backup would bring back links that were turned off. Sync keeps those.
// - The file comes from outside, so it is checked before anything is saved.
import * as v from 'valibot'
import { Binder } from './binder.js'
import { all, first, idOf, usualName } from './books.js'
import { addressOf } from './friends.js'
import { OwnStyle } from '../book/style.js'
import { checkBook, freeId } from '../engine/recipe.js'

const version = 7
const filled = v.pipe(v.string(), v.nonEmpty())
const Copy = v.object({
  app: v.literal('CookToBook'),
  version: v.number(),
  records: v.array(v.strictObject({ key: filled, changed: v.pipe(v.string(), v.isoTimestamp()), books: v.fallback(v.optional(v.array(filled)), undefined), sorted: v.fallback(v.optional(v.pipe(v.string(), v.isoTimestamp())), undefined), book: v.any() })),
  books: v.fallback(v.optional(v.array(v.fallback(v.nullable(v.strictObject({ id: filled, name: filled, changed: v.pipe(v.string(), v.isoTimestamp()) })), null)), []), []),
  styles: v.fallback(v.optional(v.array(v.fallback(v.nullable(OwnStyle), null)), []), []),
  friends: v.fallback(v.optional(v.record(v.pipe(v.string(), v.check((token) => addressOf(token) !== null)), v.literal(true))), {}),
  fonts: v.fallback(v.optional(v.record(filled, v.pipe(v.string(), v.base64())), {}), {}),
  binder: v.fallback(v.optional(Binder), undefined),
  binders: v.fallback(v.optional(v.record(v.string(), v.fallback(v.optional(Binder), undefined)), {}), {}),
  choices: v.strictObject({
    picks: v.record(v.string(), v.string()),
    brands: v.fallback(v.optional(v.record(v.string(), v.boolean())), undefined),
    own: v.array(v.strictObject({ names: v.tuple([filled]), grams: v.pipe(v.number(), v.finite(), v.gtValue(0)), amount: v.literal(1), unit: v.literal('cup'), liquid: v.literal(true) })),
  }),
})

export const makeCopy = ({ records, choices, books, binders, styles = [], friends = {}, fonts = {} }) => JSON.stringify({ app: 'CookToBook', version, records, choices, books, binders, styles, friends, fonts }, null, 1)

export function readCopy(text) {
  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('This file is not a CookToBook backup.')
  }
  if (data?.app !== 'CookToBook') throw new Error('This file is not a CookToBook backup.')
  if (data.version > version) throw new Error('This backup was saved by a newer CookToBook. Reload the page and try again.')
  const { success, output } = v.safeParse(Copy, data)
  // One recipe that cannot be read never holds back the others.
  const seen = new Set()
  const good = success ? output.records.filter(({ key, book }) => !seen.has(key) && seen.add(key) && !checkBook(book).length && book.recipes.length === 1) : []
  if (!success || (output.records.length && !good.length)) throw new Error('This backup is damaged, so nothing was changed.')
  const { binder, ...rest } = output
  return { ...rest, books: output.books.filter(Boolean), styles: output.styles.filter(Boolean), binders: { ...(binder && { [first]: binder }), ...output.binders }, records: good, unread: output.records.length - good.length }
}

export function rename(record, id) {
  const { recipes, ...rest } = record.book
  const book = { recipes: [{ ...recipes[0], id }] }
  for (const list in rest) book[list] = rest[list].map((row) => ({ ...row, recipeId: id }))
  return { ...record, book }
}

/** What opening the copy would change: records to save, and the counts to tell. */
export function mergeCopy(copy, { records, choices, books, binders = {}, styles = [], friends = {} }) {
  const mine = new Map(records.map((record) => [record.key, record]))
  const taken = records.map(idOf)
  const changes = []
  const count = { added: 0, updated: 0, kept: 0, unread: copy.unread }
  for (const record of copy.records) {
    const own = mine.get(record.key)
    if (!own) {
      const id = freeId(idOf(record), taken)
      taken.push(id)
      changes.push(rename(record, id))
      count.added++
      continue
    }
    const newer = Date.parse(record.changed) > Date.parse(own.changed)
    const sorted = record.books && Date.parse(record.sorted) > (Date.parse(own.sorted) || 0)
    if (newer || sorted) {
      const { books, sorted: _, ...text } = newer ? rename(record, idOf(own)) : own
      const mineOnly = (own.books ?? [first]).filter((id) => !copy.books.some((b) => b.id === id))
      const place = sorted ? { books: [...new Set([...record.books, ...mineOnly])], sorted: record.sorted } : { ...(own.books && { books: own.books }), ...(own.sorted && { sorted: own.sorted }) }
      changes.push({ ...text, ...place })
      count.updated++
    } else if (record.changed !== own.changed) count.kept++
  }
  const names = new Set(choices.own.map((entry) => entry.names[0]))
  // On an empty device the first book is only a stand-in.
  const standIn = !records.length && copy.version > 1 && !copy.books.some((b) => b.id === first)
  const shelf = books.filter((b) => !(standIn && b.id === first && b.name === usualName))
  for (const book of copy.books) {
    const at = shelf.findIndex((b) => b.id === book.id)
    if (at < 0) shelf.push(book)
    else if (book.id === first ? shelf[at].name === usualName : Date.parse(book.changed) > Date.parse(shelf[at].changed)) shelf[at] = book
  }
  const looks = [...styles]
  for (const style of copy.styles ?? []) {
    const at = looks.findIndex((s) => s.id === style.id)
    if (at < 0) looks.push(style)
    else if (Date.parse(style.changed) > Date.parse(looks[at].changed)) looks[at] = style
  }
  const newShelf = JSON.stringify(shelf.map((b) => [b.id, b.name])) !== JSON.stringify(books.map((b) => [b.id, b.name]))
  const newer = Object.entries(copy.binders).filter(([id, theirs]) => {
    const known = id === all.id || shelf.some((b) => b.id === id)
    return known && theirs?.now && (!binders[id]?.now || Date.parse(theirs.changed) > Date.parse(binders[id].changed))
  })
  return {
    records: changes,
    ...(looks.some((s, i) => s !== styles[i]) && { styles: looks }),
    ...(newShelf && { books: shelf }),
    ...(Object.keys(copy.friends ?? {}).some((token) => !friends[token]) && { friends: { ...friends, ...copy.friends } }),
    ...(newer.length && { binders: Object.fromEntries(newer) }),
    choices: { ...((copy.choices.brands ?? choices.brands) && { brands: { ...copy.choices.brands, ...choices.brands } }), picks: { ...copy.choices.picks, ...choices.picks }, own: [...choices.own, ...copy.choices.own.filter((entry) => !names.has(entry.names[0]))] },
    count,
  }
}
