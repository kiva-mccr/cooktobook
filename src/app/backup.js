// Purpose: the "Save a copy" file, and putting such a file back.
//
// Rules and pitfalls:
// - Opening a copy never loses anything newer: of the same recipe the latest
//   change wins, and a different recipe with the same name is added beside it.
// - The file comes from outside, so it is checked before anything is saved.
import * as v from 'valibot'
import { checkBook, freeId } from '../engine/recipe.js'

const version = 1
const filled = v.pipe(v.string(), v.nonEmpty())
const Copy = v.object({
  app: v.literal('CookToBook'),
  version: v.number(),
  records: v.array(v.strictObject({ key: filled, changed: v.pipe(v.string(), v.isoTimestamp()), book: v.any() })),
  choices: v.strictObject({
    picks: v.record(v.string(), v.string()),
    own: v.array(v.strictObject({ names: v.tuple([filled]), grams: v.pipe(v.number(), v.finite(), v.gtValue(0)), amount: v.literal(1), unit: v.literal('cup'), liquid: v.literal(true) })),
  }),
})

export const makeCopy = ({ records, choices }) => JSON.stringify({ app: 'CookToBook', version, records, choices }, null, 1)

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
  const keys = output?.records?.map((record) => record.key)
  if (!success || new Set(keys).size < keys.length || output.records.some(({ book }) => checkBook(book).length || book.recipes.length !== 1)) throw new Error('This copy is damaged, so nothing was changed.')
  return output
}

function rename(record, id) {
  const { recipes, ...rest } = record.book
  const book = { recipes: [{ ...recipes[0], id }] }
  for (const list in rest) book[list] = rest[list].map((row) => ({ ...row, recipeId: id }))
  return { ...record, book }
}

/** What opening the copy would change: records to save, and the counts to tell. */
export function mergeCopy(copy, { records, choices }) {
  const mine = new Map(records.map((record) => [record.key, record]))
  const taken = records.map((record) => record.book.recipes[0].id)
  const changes = []
  const count = { added: 0, updated: 0, kept: 0 }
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
  return {
    records: changes,
    choices: { picks: { ...copy.choices.picks, ...choices.picks }, own: [...choices.own, ...copy.choices.own.filter((entry) => !names.has(entry.names[0]))] },
    count,
  }
}
