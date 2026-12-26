// Purpose: works out what changed on this device and what changed in the
// spreadsheet since they last agreed, and puts the two together.
//
// Rules and pitfalls:
// - Changes are found by comparing with `seen`, how everything was at the last
//   sync, and never by date: nobody dates an edit made in the spreadsheet.
// - Nothing is lost. Changed on both sides keeps both versions, and changed on
//   one side wins over deleted on the other. At a first meeting there is nothing
//   to compare with, so what differs counts as changed on both sides.
// - A recipe or binder that cannot be read in the spreadsheet is left alone on
//   both sides until someone mends it.
// - The text of a recipe and the books it is in are compared apart, so ticking a
//   book here and editing the text there are not a clash.
// - A recipe's id is only a name, so it is not part of its text. The one in the
//   spreadsheet wins, or two devices would keep renaming it.
// - `seen` may be from before there were friends, so read it through whole().
// - Of a style changed on both sides, the one saved last wins. Its name must be unlike
//   the others, in the order of the spreadsheet, because names are all that tells styles apart on the screen.
// - Which style a book wears (`wears`) has no date. When both sides chose, the device
//   that syncs last wins, except at a first meeting: there the spreadsheet does.
// - Text leaves out empty fields and "food", which is what no kind means, so a new field does not make every recipe look
//   changed, and rounds numbers, because a spreadsheet may drop the last digit.
import { fields, freeId, inOrder, isWhole, newId } from '../engine/recipe.js'
import { rename } from './backup.js'
import { all, booksOf, first, idOf, titleOf, usualName } from './books.js'
import { freeName } from '../book/style.js'
import { print } from './print.js'
import { Trouble } from './trouble.js'

const empty = (value) => value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)
const round = (_, value) => (typeof value === 'number' ? Number(value.toPrecision(12)) : value)
export function textOf({ book }) {
  const tidy = (list, row) => Object.keys(fields[list]).flatMap((name) => (['recipeId', 'order'].includes(name) || (list === 'recipes' && name === 'id') || empty(row[name]) || (name === 'kind' && row[name] === 'food') ? [] : [[name, row[name]]]))
  return JSON.stringify(Object.keys(fields).map((list) => inOrder(book[list]).map((row) => tidy(list, row))), round)
}

// The same text whatever order the parts are in.
const steady = (value) => JSON.stringify(value, (_, part) => (part && typeof part === 'object' && !Array.isArray(part) ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1))) : part))
const byKey = (list, value, key = 'key') => Object.fromEntries(list.map((item) => [item[key], value(item)]))

/** Everything that is synced, as short texts to compare. */
export const piecesOf = ({ records, choices, books, binders, friends, shares, styles, wears }) => ({
  text: byKey(records, (record) => print(textOf(record))),
  places: byKey(records, (record) => [...booksOf(record)].sort().join()),
  books: byKey(books, ({ name }) => name, 'id'),
  picks: { ...choices.picks },
  brands: { ...choices.brands },
  own: Object.fromEntries(choices.own.map(({ names, grams }) => [names[0], grams])),
  binders: Object.fromEntries(Object.entries(binders).filter(([, binder]) => binder?.now).map(([id, { now, changed }]) => [id, print(JSON.stringify([now, changed]))])),
  friends: { ...friends },
  shares: Object.fromEntries(Object.entries(shares ?? {}).map(([id, share]) => [id, JSON.stringify(share)])),
  styles: byKey(styles ?? [], steady, 'id'),
  wears: { ...wears },
})
export const nothingSeen = { text: {}, places: {}, books: {}, picks: {}, brands: {}, own: {}, binders: {}, friends: {}, shares: {}, styles: {}, wears: {} }
const whole = (seen) => ({ ...nothingSeen, ...seen })

const keysOf = (...maps) => [...new Set(maps.flatMap((map) => Object.keys(map)))]

/**
 * What to remember as agreed: `state` is in the spreadsheet, and `heres` is what
 * the device held before and holds after. Where the device never had what is in
 * the spreadsheet, it stays with what it last saw, `old`.
 */
export function agreedOn(state, heres, before) {
  const old = whole(before)
  const next = piecesOf(state)
  const pieces = heres.map(piecesOf)
  const agreed = {}
  for (const part of Object.keys(nothingSeen)) {
    agreed[part] = {}
    for (const key of keysOf(next[part], old[part], ...pieces.map((p) => p[part]))) {
      const value = pieces.some((p) => p[part][key] === next[part][key]) ? next[part][key] : old[part][key]
      if (value !== undefined) agreed[part][key] = value
    }
  }
  return agreed
}

/** How many changes here are not in the spreadsheet yet. `unread` are the keys that cannot go there. */
export function waiting(state, { seen: before, unread = [] }) {
  const seen = whole(before)
  const now = piecesOf(state)
  const differ = (part) => keysOf(now[part], seen[part]).filter((key) => now[part][key] !== seen[part][key])
  const rest = ['books', 'picks', 'brands', 'own', 'binders', 'friends', 'shares', 'styles', 'wears'].flatMap(differ).length
  return [...new Set([...differ('text'), ...differ('places')])].filter((key) => !unread.includes(key)).length + (rest ? 1 : 0)
}

// Whose version counts: 'mine', 'theirs', or 'both' when both changed it.
function sideOf(seen, mine, theirs) {
  if (mine === theirs || theirs === seen) return 'mine'
  return mine === seen ? 'theirs' : 'both'
}
const later = (a, b) => (Date.parse(a) || 0) > (Date.parse(b) || 0)

/** The same recipe as one of its own, to keep beside the first. */
export function otherVersion(record, taken) {
  const id = freeId(`${idOf(record)}-other-version`, taken)
  const { recipes: [recipe], ingredients, steps, notes } = rename(record, id).book
  // Rows of their own, because ids may not repeat between recipes.
  const ids = new Map([...ingredients, ...steps].map((row) => [row.id, newId()]))
  const fresh = (rows) => rows.map((row) => ({ ...row, id: ids.get(row.id) }))
  return { ...record, key: crypto.randomUUID(), book: { recipes: [{ ...recipe, title: `${recipe.title} (other version)` }], ingredients: fresh(ingredients), steps: fresh(steps), notes: notes.map((n) => ({ ...n, id: newId(), on: isWhole(n) ? n.on : ids.get(n.on) })) } }
}

/**
 * Puts the device (`mine`) and the spreadsheet (`sheet`) together. `seen` is
 * null at a first meeting. When many recipes went missing or empty in the
 * spreadsheet, returns only { many }, to ask first: call again with `missing` as
 * 'take' or 'keep'.
 */
export function merge(mine, sheet, seen, { missing } = {}) {
  const was = whole(seen)
  const [here, there] = [piecesOf(mine), piecesOf(sheet)]
  const [myRecords, theirRecords] = [mine, sheet].map(({ records }) => new Map(records.map((r) => [r.key, r])))
  const unread = new Set(sheet.unread.map(({ key }) => key))
  // Lines without a recipe are fine when the recipe's own row was deleted.
  const inSheet = new Set([...theirRecords.keys(), ...unread])
  const known = new Set(mine.records.filter((r) => !inSheet.has(r.key)).map(idOf))
  const stray = sheet.strays.find((id) => !known.has(id))
  if (stray) throw new Trouble(`The spreadsheet has lines for “${stray}”, but no such id in the “Recipes” tab. Make the id there and the recipeId of those lines the same, or delete the lines, then sync again.`)

  const pick = new Map()
  for (const key of new Set([...theirRecords.keys(), ...myRecords.keys()])) {
    const [m, t] = [here.text[key], there.text[key]]
    let side = unread.has(key) ? 'mine' : sideOf(was.text[key], m, t)
    if (side === 'both' && m === undefined) side = 'theirs'
    else if (side === 'both' && t === undefined) side = 'mine'
    pick.set(key, side)
  }
  const hurt = [...pick].filter(([key, side]) => side === 'theirs' && myRecords.has(key) && (!theirRecords.has(key) || ['ingredients', 'steps', 'notes'].some((list) => myRecords.get(key).book[list].length && !theirRecords.get(key).book[list].length))).map(([key]) => key)
  if (hurt.length >= 5 || (hurt.length > 1 && hurt.length === mine.records.length)) {
    if (!missing) return { many: hurt.length }
    if (missing === 'keep') for (const key of hurt) pick.set(key, 'mine')
  }

  const count = { added: 0, updated: 0, removed: 0, both: [], unread: sheet.unread.map(({ title }) => title) }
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
      count.both.push(titleOf(m))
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
  const taken = [...sheet.unread.map(({ id }) => id), ...records.filter((r) => theirRecords.has(r.key)).map((r) => idOf(theirRecords.get(r.key)))]
  const named = records.map((record) => {
    const theirs = theirRecords.get(record.key)
    const id = theirs ? idOf(theirs) : unread.has(record.key) ? idOf(record) : freeId(idOf(record), taken)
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
    let side = sheet.damaged[id] ? 'mine' : sideOf(was.binders[id], here.binders[id], there.binders[id])
    if (side === 'both') side = t && (!here.binders[id] || later(t.changed, m.changed)) ? 'theirs' : 'mine'
    const { now, changed } = (side === 'theirs' ? t : m) ?? {}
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
  const brands = settings('brands')
  // An app from before there were friends may have made the spreadsheet anew.
  const friends = sheet.knowsFriends ? settings('friends') : { ...sheet.friends, ...mine.friends }
  const shares = {}
  for (const id of keysOf(here.shares, there.shares)) {
    const share = sheet.knowsFriends && !sheet.badShares[id] ? mergeShare(mine.shares?.[id], sheet.shares[id], was.shares[id]) : mine.shares?.[id] ?? sheet.shares[id]
    if (share) shares[id] = share
  }
  const wears = {}
  for (const id of keysOf(there.wears, here.wears).filter((name) => shelf.has(name))) {
    const [m, t] = [here.wears[id], there.wears[id]]
    const side = sideOf(was.wears[id], m, t)
    wears[id] = t && (!m || side === 'theirs' || (side === 'both' && !seen?.wears)) ? t : m
  }
  return { state: { records: named, choices: { ...(Object.keys(brands).length && { brands }), picks: settings('picks'), own }, books, binders, friends, shares, styles: mergeStyles(mine, sheet, was.styles, here.styles, there.styles), wears }, count }
}

function mergeStyles({ styles: mine = [] }, { styles: theirs, knowsStyles, damaged }, was, here, there) {
  const [m, t] = [mine, theirs].map((list) => new Map(list.map((style) => [style.id, style])))
  const styles = [...new Set([...t.keys(), ...m.keys()])].flatMap((id) => {
    const [ours, other] = [m.get(id), t.get(id)]
    // As it is written there, or two devices would keep writing their own order of its parts.
    if (ours && other && here[id] === there[id]) return other
    // A spreadsheet made by an app from before styles were synced says nothing about them.
    let side = damaged[`style: ${id}`] || (!knowsStyles && !other) ? 'mine' : sideOf(was[id], here[id], there[id])
    if (side === 'both') side = !ours || (other && later(other.changed, ours.changed)) ? 'theirs' : 'mine'
    return (side === 'theirs' ? other : ours) ?? []
  })
  const taken = []
  return styles.map((style) => {
    const name = freeName(style.name, taken)
    taken.push(name)
    return name === style.name ? style : { ...style, name }
  })
}

// Off wins, and so do stories that stay private.
function mergeShare(mine, theirs, seen) {
  const [m, t] = [mine, theirs].map((share) => share && JSON.stringify(share))
  const side = sideOf(seen, m, t)
  if (side !== 'both') return side === 'mine' ? mine : theirs
  if (!mine || !theirs) return undefined
  if (mine.file !== theirs.file) return theirs
  const was = seen && JSON.parse(seen)
  const known = was?.file === mine.file
  const stories = mine.stories === theirs.stories ? mine.stories : known ? !was.stories : false
  return { ...theirs, by: known && mine.by === was.by ? theirs.by : mine.by, stories }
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
    const book = side === 'both' ? (!m || (t && (later(t.changed, m.changed) || (m.name === usualName && !later(m.changed, t.changed)))) ? t : m) : side === 'theirs' ? t : m
    return book ? [book] : []
  })
}

/** What has to be saved on the device to get from `mine` to `state`. */
export function changesTo(state, mine) {
  const [now, next] = [piecesOf(mine), piecesOf(state)]
  const ids = Object.fromEntries(mine.records.map((r) => [r.key, idOf(r)]))
  const same = (part) => JSON.stringify(Object.entries(now[part]).sort()) === JSON.stringify(Object.entries(next[part]).sort())
  return {
    records: state.records.filter((r) => now.text[r.key] !== next.text[r.key] || now.places[r.key] !== next.places[r.key] || ids[r.key] !== idOf(r)),
    gone: mine.records.map((r) => r.key).filter((key) => !(key in next.text)),
    ...(!['picks', 'brands', 'own'].every(same) && { choices: state.choices }),
    ...(!same('books') && { books: state.books }),
    ...(!same('friends') && { friends: state.friends }),
    ...(!same('shares') && { shares: state.shares }),
    ...(!same('styles') && { styles: state.styles }),
    ...(!same('wears') && { wears: state.wears }),
    // null removes one, but not a PDF that was only just made.
    binders: Object.fromEntries(keysOf(next.binders, now.binders).filter((id) => next.binders[id] !== now.binders[id]).map((id) => [id, state.binders[id] ?? (mine.binders[id].made ? { ...mine.binders[id], now: null } : null)])),
  }
}
