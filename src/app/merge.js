// Purpose: works out what changed on this device and what changed in the
// spreadsheet since they last agreed, and puts the two together.
//
// Rules and pitfalls:
// - Changes are found by comparing with `seen`, how everything was at the last
//   sync, and never by date: nobody dates an edit made in the spreadsheet.
// - Nothing is lost. Changed on both sides keeps both versions, and changed on
//   one side wins over deleted on the other. Only at a first meeting, when there
//   is nothing to compare with, the latest date wins, as with a copy file.
// - The text of a recipe and the books it is in are compared apart, so ticking a
//   book here and editing the text there are not a clash.
// - A recipe's id is only a name, so it is not part of its text. The one in the
//   spreadsheet wins, or two devices would keep renaming it.
// - Text leaves out empty fields, so a new field does not make every recipe look
//   changed, and rounds numbers, because a spreadsheet may drop the last digit.
import { fields, freeId, newId } from '../engine/recipe.js'
import { rename } from './backup.js'
import { all, booksOf, first, usualName } from './books.js'
import { Trouble } from './sheet.js'

const empty = (value) => value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)
const round = (_, value) => (typeof value === 'number' ? Number(value.toPrecision(12)) : value)
export function textOf({ book }) {
  const tidy = (list, row) => Object.keys(fields[list]).flatMap((name) => (['recipeId', 'order'].includes(name) || (list === 'recipes' && name === 'id') || empty(row[name]) ? [] : [[name, row[name]]]))
  const inOrder = (rows) => [...rows].sort((a, b) => a.order - b.order || 0)
  return JSON.stringify(Object.keys(fields).map((list) => inOrder(book[list]).map((row) => tidy(list, row))), round)
}
const byKey = (list, value, key = 'key') => Object.fromEntries(list.map((item) => [item[key], value(item)]))

/** Everything that is synced, as plain texts to compare. */
export const piecesOf = ({ records, choices, books, binders }) => ({
  text: byKey(records, textOf),
  places: byKey(records, (record) => [...booksOf(record)].sort().join()),
  books: byKey(books, ({ name }) => name, 'id'),
  picks: { ...choices.picks },
  own: Object.fromEntries(choices.own.map(({ names, grams }) => [names[0], grams])),
  binders: Object.fromEntries(Object.entries(binders).filter(([, binder]) => binder?.now).map(([id, { now, changed }]) => [id, JSON.stringify([now, changed])])),
})
export const nothingSeen = { text: {}, places: {}, books: {}, picks: {}, own: {}, binders: {} }

const keysOf = (...maps) => [...new Set(maps.flatMap((map) => Object.keys(map)))]

/** How many changes here are not in the spreadsheet yet. */
export function waiting(state, seen) {
  const now = piecesOf(state)
  const differ = (part) => keysOf(now[part], seen[part]).filter((key) => now[part][key] !== seen[part][key])
  const rest = ['books', 'picks', 'own', 'binders'].flatMap(differ).length
  return new Set([...differ('text'), ...differ('places')]).size + (rest ? 1 : 0)
}

// Whose version counts: 'mine', 'theirs', or 'both' when both changed it.
function sideOf(seen, mine, theirs) {
  if (mine === theirs || theirs === seen) return 'mine'
  return mine === seen ? 'theirs' : 'both'
}
const later = (a, b) => (Date.parse(a) || 0) > (Date.parse(b) || 0)

function otherVersion(record, taken) {
  const id = freeId(`${record.book.recipes[0].id}-other-version`, taken)
  const { recipes: [recipe], ingredients, steps, notes } = rename(record, id).book
  // Rows of their own, because ids may not repeat between recipes.
  const ids = new Map([...ingredients, ...steps].map((row) => [row.id, newId()]))
  const fresh = (rows) => rows.map((row) => ({ ...row, id: ids.get(row.id) }))
  return { ...record, key: crypto.randomUUID(), book: { recipes: [{ ...recipe, title: `${recipe.title} (other version)` }], ingredients: fresh(ingredients), steps: fresh(steps), notes: notes.map((n) => ({ ...n, id: newId(), on: ids.get(n.on) ?? null })) } }
}

/**
 * Puts the device (`mine`) and the spreadsheet (`sheet`) together. `seen` is
 * null at a first meeting. When many recipes went missing or empty in the
 * spreadsheet, returns only { many }, to ask first: call again with `missing` as
 * 'take' or 'keep'.
 */
export function merge(mine, sheet, seen, { missing } = {}) {
  const was = seen ?? nothingSeen
  const [here, there] = [piecesOf(mine), piecesOf(sheet)]
  const [myRecords, theirRecords] = [mine, sheet].map(({ records }) => new Map(records.map((r) => [r.key, r])))
  const unread = new Set(sheet.unread.map(({ key }) => key))
  const lost = sheet.unread.find(({ key }) => !myRecords.has(key) && !(key in was.text))
  if (lost) throw new Trouble(`“${lost.title}” cannot be read from the spreadsheet. Correct it there, or bring it back with File > Version history, then sync again.`)
  const known = new Set(mine.records.map((r) => r.book.recipes[0].id))
  const stray = sheet.strays.find((id) => !known.has(id))
  if (stray) throw new Trouble(`The spreadsheet has lines for “${stray}”, but no such id in the “Recipes” tab. Correct the recipeId of those lines or delete them, then sync again.`)

  const pick = new Map()
  for (const key of new Set([...theirRecords.keys(), ...myRecords.keys()])) {
    const [m, t] = [here.text[key], there.text[key]]
    let side = unread.has(key) ? 'mine' : sideOf(was.text[key], m, t)
    if (side === 'both' && m === undefined) side = 'theirs'
    else if (side === 'both' && t === undefined) side = 'mine'
    else if (side === 'both' && !seen) side = later(theirRecords.get(key).changed, myRecords.get(key).changed) ? 'theirs' : 'mine'
    pick.set(key, side)
  }
  const hurt = [...pick].filter(([key, side]) => side === 'theirs' && myRecords.has(key) && (!theirRecords.has(key) || ['ingredients', 'steps'].some((list) => myRecords.get(key).book[list].length && !theirRecords.get(key).book[list].length))).map(([key]) => key)
  if (hurt.length >= 5 || (hurt.length > 1 && hurt.length === mine.records.length)) {
    if (!missing) return { many: hurt.length }
    if (missing === 'keep') for (const key of hurt) pick.set(key, 'mine')
  }

  const count = { added: 0, updated: 0, removed: 0, both: [], unread: unread.size }
  const records = []
  const others = []
  for (const [key, side] of pick) {
    const [m, t] = [myRecords.get(key), theirRecords.get(key)]
    const from = side === 'theirs' ? t : m
    if (!from) {
      if (m) count.removed++
      continue
    }
    if (!m) count.added++
    else if (side === 'theirs') count.updated++
    if (side === 'both') {
      count.both.push(m.book.recipes[0].title)
      others.push(t)
    }
    let record = from
    if (m && t) {
      // An edit by hand is not dated, so it gets today's date.
      const changed = side === 'theirs' && !later(t.changed, m.changed) ? new Date().toISOString() : from.changed
      const sorted = [m.sorted, t.sorted].sort((a, b) => (later(a, b) ? -1 : 1))[0]
      record = { key, changed, books: placesOf(m, t, seen && was.places[key]), ...(sorted && { sorted }), book: from.book }
    }
    records.push(record)
  }

  // Ids must be unique. Those in the spreadsheet stay.
  const idOf = (record) => record.book.recipes[0].id
  const taken = records.filter((r) => theirRecords.has(r.key)).map((r) => idOf(theirRecords.get(r.key)))
  const named = records.map((record) => {
    const theirs = theirRecords.get(record.key)
    const id = theirs ? idOf(theirs) : freeId(idOf(record), taken)
    if (!theirs) taken.push(id)
    return idOf(record) === id ? record : rename(record, id)
  })
  for (const record of others) {
    const copy = otherVersion(record, taken)
    taken.push(idOf(copy))
    named.push(copy)
  }

  const books = mergeBooks(mine, sheet, seen)
  const shelf = new Set([all.id, ...books.map(({ id }) => id)])
  const binders = {}
  for (const id of keysOf(sheet.binders, mine.binders).filter((name) => shelf.has(name))) {
    const [m, t] = [mine.binders[id], sheet.binders[id]]
    let side = there.binders[id] === undefined ? 'mine' : sideOf(was.binders[id], here.binders[id], there.binders[id])
    if (side === 'both') side = later(t.changed, m?.changed) ? 'theirs' : 'mine'
    const { now, changed } = side === 'theirs' ? t : m
    if (now) binders[id] = { now, made: m?.made ?? null, changed }
  }
  const settings = (part) => {
    const result = {}
    for (const key of keysOf(there[part], here[part])) {
      const theirs = sideOf(was[part][key], here[part][key], there[part][key]) === 'theirs' || here[part][key] === undefined && there[part][key] !== was[part][key]
      const value = (theirs ? there : here)[part][key]
      if (value !== undefined) result[key] = value
    }
    return result
  }
  const own = Object.entries(settings('own')).map(([name, grams]) => ({ names: [name], grams, amount: 1, unit: 'cup', liquid: true }))
  return { state: { records: named, choices: { picks: settings('picks'), own }, books, binders }, count }
}

function placesOf(mine, theirs, seen) {
  const [m, t] = [booksOf(mine), booksOf(theirs)]
  if (seen === null || seen === undefined) return later(mine.sorted, theirs.sorted) ? m : t
  const was = seen.split(',')
  return [...new Set([...t, ...m])].filter((id) => (m.includes(id) !== was.includes(id) ? m : t).includes(id))
}

function mergeBooks(mine, sheet, seen) {
  // On a new device the first book is only a stand-in.
  const standIn = ({ id, name }) => !seen && !sheet.empty && id === first && name === usualName && !mine.records.some((r) => booksOf(r).includes(first))
  const [here, there] = [mine.books.filter((book) => !standIn(book)), sheet.books].map((list) => new Map(list.map((book) => [book.id, book])))
  return [...new Set([...there.keys(), ...here.keys()])].flatMap((id) => {
    const [m, t] = [here.get(id), there.get(id)]
    const side = sideOf(seen?.books[id], m?.name, t?.name)
    const book = side === 'both' ? (!m || (t && later(t.changed, m.changed)) ? t : m) : side === 'theirs' ? t : m
    return book ? [book] : []
  })
}

/** What has to be saved on the device to get from `mine` to `state`. */
export function changesTo(state, mine) {
  const [now, next] = [piecesOf(mine), piecesOf(state)]
  const ids = Object.fromEntries(mine.records.map((r) => [r.key, r.book.recipes[0].id]))
  const same = (part) => JSON.stringify(Object.entries(now[part]).sort()) === JSON.stringify(Object.entries(next[part]).sort())
  return {
    records: state.records.filter((r) => now.text[r.key] !== next.text[r.key] || now.places[r.key] !== next.places[r.key] || ids[r.key] !== r.book.recipes[0].id),
    gone: mine.records.map((r) => r.key).filter((key) => !(key in next.text)),
    ...(!(same('picks') && same('own')) && { choices: state.choices }),
    ...(!same('books') && { books: state.books }),
    binders: Object.fromEntries(Object.keys(next.binders).filter((id) => next.binders[id] !== now.binders[id]).map((id) => [id, state.binders[id]])),
  }
}
