// Purpose: turns everything the app keeps into the tabs of the Google
// spreadsheet, and reads them back. No network here.
//
// Rules and pitfalls:
// - People edit the spreadsheet by hand. What cannot be read is never taken for
//   deleted and never written over: its rows are kept in `unread` or `damaged`
//   and put back as they are, or reading stops with a Trouble that says in plain
//   words what to correct.
// - The columns of the first four tabs follow from the recipe format (`fields`
//   in recipe.js), and are found by their heading. So a new field needs nothing
//   here, as long as recipes without it are still valid. Raise `format` only for
//   a change that an older app would get wrong.
// - `readAs` is the measures (and "drink") and text a line's parts and weight were made from.
//   When it differs from the line, someone edited the line by hand, and it is
//   read again. So write it from what was read, never by itself.
// - A swap belongs to the line above it. When someone deletes that line and leaves
//   the swap, it goes to the line before.
// - Columns that people add are carried along with their row.
// - A cell in Excel holds 32,767 characters, fewer than in Google Sheets, and people
//   may move from one to the other. Long settings go on in the next cells.
// - "moved" says that the recipes went to another service, and what they were then.
//   See exchange.js.
// - Whoever the spreadsheet is shared with can read the friends in it. So never put
//   anything there that lets someone change a shared book.
import * as v from 'valibot'
import { leaveOut, noChoices, reweigh, withSalts } from '../engine/check.js'
import { checkBook, fields, fixed, inOrder, readRow, newId, rulesOf, settleNotes, slug } from '../engine/recipe.js'
import { OwnStyle } from '../book/style.js'
import { Binder } from './binder.js'
import { booksOf } from './books.js'
import { addressOf, readShare } from './friends.js'
import { nothingSeen } from './merge.js'
import { Trouble } from './trouble.js'

const format = 3 // 2: notes at the top, 3: swaps
const lists = { Recipes: 'recipes', Ingredients: 'ingredients', Steps: 'steps', Notes: 'notes' }
const more = { Recipes: ['books', 'changed', 'sorted', 'key'], Ingredients: ['readAs'] }
const columns = {
  ...Object.fromEntries(Object.entries(lists).map(([tab, list]) => [tab, [...Object.keys(fields[list]), ...(more[tab] ?? [])]])),
  Books: ['id', 'name', 'changed'],
  Settings: ['name', 'value'],
}
export const tabNames = Object.keys(columns)
/** How many columns are ours. They come first; what people add comes after. */
export const widthOf = (tab) => (tab === 'Settings' ? Infinity : columns[tab].length)

/** Rows as a text to compare, without what a spreadsheet may drop. */
export const trimmed = (rows) => {
  const lines = rows.map((row) => row.slice(0, row.findLastIndex((cell) => cell !== '' && cell !== null) + 1).map((cell) => (typeof cell === 'number' ? Number(cell.toPrecision(12)) : cell)))
  return JSON.stringify(lines.slice(0, lines.findLastIndex((row) => row.length) + 1))
}

const inside = (schema) => (schema.wrapped ? inside(schema.wrapped) : schema)
/** Whether a column is ours and holds text. */
export const isText = (tab, heading) => tab !== 'Settings' && columns[tab].includes(heading) && !(fields[lists[tab]]?.[heading] && ['number', 'boolean'].includes(inside(fields[lists[tab]][heading]).type))

const blank = (cell) => cell === undefined || cell === null || cell === ''
const isDate = (text) => v.is(v.pipe(v.string(), v.isoTimestamp()), text)

function fromCell(schema, cell) {
  let inner = schema
  let none
  while (inner.wrapped) {
    if (inner.type === 'nullable') none = null
    inner = inner.wrapped
  }
  if (schema.type === 'optional' && v.is(schema, '')) none = ''
  if (blank(cell) || (!['string', 'picklist'].includes(inner.type) && !String(cell).trim())) return inner !== schema ? none : inner.type === 'string' ? '' : inner.type === 'array' ? [] : undefined
  if (inner.type === 'number') return typeof cell === 'string' ? Number(cell) : cell
  if (inner.type === 'boolean') return cell === true || /^true$/i.test(cell)
  if (['array', 'strict_object', 'object', 'record'].includes(inner.type)) return JSON.parse(cell)
  return String(cell)
}
const toCell = (value) => (blank(value) ? '' : typeof value === 'object' ? JSON.stringify(value) : value)

/** The rows of a tab: { at, cells, extra }, and the headings that are not ours. */
function rowsOf(tab, values) {
  const [head = [], ...rows] = values
  const width = Math.max(0, ...values.map((row) => row.length))
  const headings = Array.from({ length: width }, (_, i) => String(head[i] ?? '').trim())
  const ours = new Map(columns[tab].map((name) => [name, headings.indexOf(name)]))
  const others = headings.map((_, i) => i).filter((i) => ![...ours.values()].includes(i))
  return {
    headings,
    added: others.map((i) => headings[i]),
    rows: rows.flatMap((row, i) => (row.every(blank) ? [] : [{ at: i + 2, cells: Object.fromEntries([...ours].map(([name, at]) => [name, row[at]])), extra: others.map((at) => row[at] ?? '') }])),
  }
}

function readSettings(rows) {
  const found = { devices: {}, picks: {}, brands: {}, own: [], binders: {}, friends: {}, shares: {}, badShares: {}, styles: [], wears: {}, damaged: {}, others: [] }
  for (const row of rows.slice(1)) {
    const [name, ...cells] = row
    if (blank(name)) continue
    const value = cells.filter((cell) => !blank(cell)).join('')
    const [, kind, rest] = /^(\w+)(?:: | )?(.*)$/s.exec(name) ?? []
    try {
      if (name === 'format') found.format = Number(value)
      else if (name === 'headings') found.headings = JSON.parse(value)
      else if (name === 'devices') found.devices = JSON.parse(value)
      else if (name === 'knows friends') found.knowsFriends = true
      else if (name === 'knows styles') found.knowsStyles = true
      else if (name === 'moved') {
        const { service, file, seen } = JSON.parse(value)
        found.moved = { service: String(service), file, ...(seen && { seen: { ...nothingSeen, ...seen } }) }
      } else if (kind === 'match' && value) found.picks[rest] = value
      else if (kind === 'brand' && /^(true|false)$/i.test(value)) found.brands[rest] = /^true$/i.test(value)
      else if (kind === 'weight' && Number(value) > 0) found.own.push({ names: [rest], grams: Number(value), amount: 1, unit: 'cup', liquid: true })
      else if (kind === 'binder') found.binders[rest] = v.parse(Binder, JSON.parse(value))
      else if (kind === 'friend' && addressOf(rest) && /^true$/i.test(value)) found.friends[rest] = true
      else if (kind === 'share') found.shares[rest] = readShare(JSON.parse(value))
      else if (kind === 'style' && rest) found.styles.push(v.parse(v.pipe(OwnStyle, v.check(({ id }) => id === rest)), JSON.parse(value)))
      else if (kind === 'styleOf' && rest) value && (found.wears[rest] = value)
      else found.others.push(row)
    } catch {
      if (kind === 'share') found.badShares[rest] = row
      // Also a binder from a newer app. The rest is checked below.
      if (kind === 'binder') found.damaged[rest] = row
      if (kind === 'style') found.damaged[name] = row
      if (name === 'moved') found.moved = { service: '' }
    }
  }
  return found
}

const readAsOf = ({ measures, drink }, text) => `${measures}${drink ? ' drink' : ''}: ${text}`
const textRead = (readAs) => /^\w+(?: drink)?: (.*)$/s.exec(readAs ?? '')?.[1]
function readLine(line, readAs, { choices, ...rules }) {
  const original = line.original.replace(/\s*\n\s*/g, ' ').trim()
  // Someone made a linked recipe an ingredient, or the other way round.
  const turned = (line.reason === 'a recipe') !== (line.swap === 'make')
  if (!turned && readAs === readAsOf(rules, line.original)) {
    // A weight that was typed in, or emptied, by hand.
    const weighed = ['weighed', 'given'].includes(line.status)
    if (weighed && line.grams === null) return leaveOut(line)
    return !weighed && line.grams !== null ? { ...line, status: 'given', reason: '' } : line
  }
  const text = textRead(readAs)
  // Only the size of the cups, or food or drink, was changed.
  if (!turned && text === line.original) return fixed.includes(line.reason) ? line : reweigh(line, { ...rules, choices })
  // A linked recipe with another title typed over it is found again by that.
  return { ...readRow({ ...line, original }, { ...rules, choices }), id: line.id, recipeId: line.recipeId, order: line.order, section: line.section }
}

/** In order, with a place and an id for the rows that people added. */
function placed(rows) {
  const place = ({ order }) => (order > 0 ? order : Infinity)
  const sorted = [...rows].sort((a, b) => (place(a) === place(b) ? 0 : place(a) - place(b)))
  const fine = sorted.every(({ order }, i) => Number.isInteger(order) && order > (sorted[i - 1]?.order ?? 0))
  return fine ? sorted : sorted.map((row, i) => ({ ...row, order: i + 1 }))
}

/**
 * Reads the tabs, each a list of rows of cells. Returns what the app keeps, with
 * `unread` recipes ({ key, id, title, rows }), `strays`: the recipe ids that have lines but
 * no row in Recipes, and what writeSheet() needs to put everything back.
 */
export function readSheet(values) {
  const nothing = { records: [], choices: noChoices, books: [], binders: {}, friends: {}, shares: {}, badShares: {}, styles: [], wears: {}, unread: [], strays: [], devices: {}, damaged: {}, others: [], added: {}, extras: {} }
  if (tabNames.every((tab) => values[tab].every((row) => row.every(blank)))) return { ...nothing, empty: true }
  const { format: found, headings, devices, picks, brands, own, binders, friends, shares, badShares, knowsFriends, styles, wears, knowsStyles, damaged, others, moved } = readSettings(values.Settings)
  if (found > format) throw new Trouble('The spreadsheet was saved by a newer CookToBook. Reload the page and try again.')
  if (!found || !headings) throw new Trouble('The “Settings” tab of the spreadsheet is damaged. Bring back an older version of the file, then sync again.')

  const tables = {}
  const [added, extras] = [{}, {}]
  for (const tab of tabNames.filter((name) => name !== 'Settings')) {
    tables[tab] = rowsOf(tab, values[tab])
    const gone = (headings[tab] ?? []).find((name) => !tables[tab].headings.includes(name))
    if (gone) throw new Trouble(`The heading “${gone}” is missing from the “${tab}” tab of the spreadsheet. Put it back in the first row, then sync again.`)
    added[tab] = tables[tab].added
  }
  const keepExtra = (tab, id, { extra }) => extra.some((cell) => !blank(cell)) && (extras[`${tab} ${id}`] = extra)

  const choices = { ...(Object.keys(brands).length && { brands }), picks, own }
  const taken = new Set()
  const recipes = tables.Recipes.rows.map((row) => {
    const { cells, at } = row
    const title = String(cells.title ?? '').trim()
    const key = blank(cells.key) ? crypto.randomUUID() : String(cells.key)
    const id = blank(cells.id) ? slug(title) : String(cells.id)
    if (!title && blank(cells.key)) throw new Trouble(`Row ${at} of the “Recipes” tab has no title. Give it one or delete the row, then sync again.`)
    for (const name of [`key ${key}`, `id ${id}`]) {
      if (taken.has(name)) throw new Trouble(`The “Recipes” tab of the spreadsheet has “${title || id}” twice, with the same key or id. Delete one of the two rows, then sync again.`)
      taken.add(name)
    }
    keepExtra('Recipes', key, row)
    return { key, id, title, cells: { ...cells, key, id }, rows: { Ingredients: [], Steps: [], Notes: [] } }
  })
  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]))
  const strays = new Set()
  const ids = new Set()
  for (const tab of ['Ingredients', 'Steps', 'Notes']) {
    for (const row of tables[tab].rows) {
      const text = row.cells[tab === 'Ingredients' ? 'original' : 'text']
      if (blank(row.cells.recipeId) && !blank(text)) throw new Trouble(`Row ${row.at} of the “${tab}” tab does not say which recipe it belongs to. Fill in its recipeId or delete the row, then sync again.`)
      if (blank(text) || !String(text).trim()) continue // Emptied by hand: the line is gone.
      const id = blank(row.cells.id) || ids.has(String(row.cells.id)) ? newId() : String(row.cells.id)
      ids.add(id)
      const recipe = byId.get(String(row.cells.recipeId))
      if (!recipe) strays.add(String(row.cells.recipeId))
      else recipe.rows[tab].push({ ...row.cells, id })
      keepExtra(tab, id, row)
    }
  }

  const unread = []
  const records = recipes.flatMap(({ key, id, title, cells, rows }) => {
    try {
      const decode = (list, row) => Object.fromEntries(Object.entries(fields[list]).flatMap(([name, schema]) => {
        const value = fromCell(schema, row[name])
        return value === undefined ? [] : [[name, value]]
      }))
      const recipe = decode('recipes', { ...cells, id, title, measures: cells.measures || 'us' })
      const steps = placed(rows.Steps.map((row) => decode('steps', row)))
      const typed = rows.Ingredients.map((row) => decode('ingredients', { ...row, swap: String(row.swap ?? '').trim().toLowerCase() }))
      const options = { ...rulesOf(recipe), choices: withSalts(choices, typed.filter((line, i) => line.match && line.marks.length && textRead(rows.Ingredients[i].readAs) === line.original)) }
      const ingredients = placed(typed.map((line, i) => readLine(line, rows.Ingredients[i].readAs, options)))
      const notes = settleNotes(rows.Notes.map((row) => decode('notes', { ...row, kind: row.kind || 'tip' })), { ingredients, steps })
      const book = { recipes: [recipe], ingredients, steps, notes }
      if (checkBook(book).length) throw new Error('not a recipe')
      return [{
        key,
        changed: isDate(cells.changed) ? cells.changed : new Date().toISOString(),
        books: [...new Set(String(cells.books ?? '').split(',').map((name) => name.trim()).filter(Boolean))],
        ...(isDate(cells.sorted) && { sorted: cells.sorted }),
        book,
      }]
    } catch {
      unread.push({ key, id, title: title || id, rows: { Recipes: [cells], ...rows } })
      return []
    }
  })

  const books = tables.Books.rows.filter(({ cells }) => !blank(cells.name)).map((row) => {
    const { id, name, changed } = row.cells
    const book = { id: blank(id) ? crypto.randomUUID() : String(id), name: String(name), changed: isDate(changed) ? changed : new Date().toISOString() }
    keepExtra('Books', book.id, row)
    return book
  })
  return { records, choices, books: books.filter((b, i) => books.findIndex(({ id }) => id === b.id) === i), binders, friends, shares, badShares, knowsFriends, styles: styles.filter((s, i) => styles.findIndex(({ id }) => id === s.id) === i), wears, knowsStyles, unread, strays: [...strays], devices, damaged, others, moved, added, extras }
}

const long = (value) => JSON.stringify(value).match(/.{1,16000}/gsu)

/** The same tabs, with a note that the recipes moved to `service`. */
export const withNote = (values, note) => ({ ...values, Settings: [...values.Settings.filter(([name]) => name !== 'moved'), ['moved', ...long(note)]] })

/** The tabs that hold `state`. `sheet` is what readSheet() found before. */
export function writeSheet({ records: everything, choices, books, binders, friends = {}, shares = {}, styles = [], wears = {} }, { unread, devices, damaged, others, added, extras, badShares = {} }) {
  const records = everything.filter(({ key }) => !unread.some((recipe) => recipe.key === key))
  const tabs = {}
  const table = (tab, rows) => {
    const names = [...columns[tab], ...(added[tab] ?? [])]
    const asTheyWere = unread.flatMap((recipe) => (recipe.rows[tab] ?? []).map((cells) => [tab === 'Recipes' ? cells.key : cells.id, cells]))
    tabs[tab] = [names, ...[...rows, ...asTheyWere].map(([id, row]) => [...columns[tab].map((name) => toCell(row[name])), ...(extras[`${tab} ${id}`] ?? (added[tab] ?? []).map(() => ''))])]
  }
  table('Recipes', records.map((r) => [r.key, { ...r.book.recipes[0], key: r.key, books: booksOf(r).join(', '), changed: r.changed, sorted: r.sorted }]))
  const all = (list) => records.flatMap((r) => inOrder(r.book[list]).map((row) => [row.id, row, rulesOf(r.book.recipes[0])]))
  table('Ingredients', all('ingredients').map(([id, row, rules]) => [id, { ...row, readAs: readAsOf(rules, row.original) }]))
  table('Steps', all('steps'))
  table('Notes', all('notes'))
  table('Books', books.map((book) => [book.id, book]))
  const headings = Object.fromEntries(Object.entries(columns).filter(([tab]) => tab !== 'Settings'))
  tabs.Settings = [
    columns.Settings,
    ['format', format],
    ['headings', ...long(headings)],
    ['devices', ...long(devices)],
    ...Object.entries(choices.picks).map(([name, match]) => [`match: ${name}`, match]),
    ...Object.entries(choices.brands ?? {}).map(([name, is]) => [`brand: ${name}`, is]),
    ...choices.own.map(({ names, grams }) => [`weight: ${names[0]}`, grams]),
    ...Object.values(damaged),
    ...Object.entries(binders).filter(([id]) => !damaged[id]).map(([id, binder]) => [`binder ${id}`, ...long(binder)]),
    // Without it, an older app made this file, and missing friends were not removed.
    ['knows friends', true],
    ...Object.keys(friends).map((token) => [`friend: ${token}`, true]),
    ...Object.entries(shares).map(([id, share]) => [`share: ${id}`, JSON.stringify(share)]),
    ...Object.entries(badShares).flatMap(([id, row]) => (shares[id] ? [] : [row])),
    // The same, for styles.
    ['knows styles', true],
    ...styles.filter(({ id }) => !damaged[`style: ${id}`]).map((style) => [`style: ${style.id}`, ...long(style)]),
    ...Object.entries(wears).map(([id, style]) => [`styleOf: ${id}`, style]),
    ...others,
  ]
  for (const rows of Object.values(tabs)) {
    const cell = rows.flat().find((value) => typeof value === 'string' && value.length > 32767)
    if (cell) throw new Trouble(`This text is too long for a spreadsheet: “${cell.slice(0, 40)}…”. Split it up, then sync again.`)
  }
  return tabs
}
