// Purpose: what is being changed in one place of a recipe, and putting it in.
//
// Rules and pitfalls:
// - What is being changed is kept in localStorage while someone types, so it is
//   plain JSON. `said` means that the words or how they are read were changed,
//   `touched` that anything was.
//   `list` is "ingredients", "steps", "whole" (notes on the whole recipe, `id` is
//   where they stand), "info" (title and facts) or "heading".
// - Only what was touched is put in. The rest may have changed in another tab or
//   on another device since it was opened, and must stay.
// - When the line is gone by then, all of it becomes a new line, so nothing typed is lost.
import { reweigh, withMatches } from '../engine/check.js'
import { fixed, newId, putHeading, putLine, readRow, reviseRecipe, rulesOf, swapParts, typedText, withSwaps } from '../engine/recipe.js'

/** `id` is undefined for a new line. */
export function openLine(book, list, id) {
  const notes = book.notes.filter((n) => (list === 'whole' ? n.on === id : id && n.on === id)).map(({ id, kind, text, on }) => ({ id, kind, text, on }))
  if (list === 'info') return { list, info: {} }
  if (list === 'whole') return { list, id, notes: notes.length ? notes : [blankNote(id)] }
  if (list === 'steps') return { list, id, text: book.steps.find((s) => s.id === id)?.text ?? '', notes }
  if (list === 'heading') return { list, id, text: book.ingredients.find((r) => r.id === id).section }
  const { line, swaps } = withSwaps(book.ingredients).find((group) => group.line.id === id) ?? { swaps: [] }
  return { list, id, text: line?.original ?? '', swaps: swaps.map(openSwap), notes }
}
function openSwap(rows) {
  const [first] = rows
  const made = first.swap === 'make'
  return { key: first.id, was: first.id, text: made ? '' : rows.map((row) => row.original).join('\n'), ...(made ? { make: { title: first.original, link: first.link } } : { rows }) }
}
export const blankNote = (on = null) => ({ id: newId(), kind: on === 'top' ? 'story' : 'tip', text: '', on, isNew: true })
export const blankSwap = () => ({ key: newId(), text: '' })

/** The choices to read a line with: also what was picked in this recipe, and just now. */
export function choicesFor(book, { choices: picked, salts }, choices) {
  const known = withMatches(picked ?? choices, book.ingredients)
  return { ...known, salts: { ...known.salts, ...salts } }
}

/** An ingredient as it is read while someone types. `saved` stays as it is while it says the same. */
export function readLine(book, text, saved, choices) {
  const original = text.trim()
  if (!original || /\n/.test(original)) return undefined
  return saved?.original === original ? saved : readRow({ original }, { ...rulesOf(book.recipes[0]), choices })
}
/** The same for the parts of a swap. */
export const readSwap = (book, text, saved = [], choices) => swapParts(text).map((part) => ({ ...(saved.find((row) => row.original === part.original) ?? { id: newId(), ...readRow(part, { ...rulesOf(book.recipes[0]), choices }) }), swap: part.swap }))

const isThere = (book, { list, id }) => (list === 'steps' ? book.steps.some((s) => s.id === id) : withSwaps(book.ingredients).some(({ line }) => line.id === id))

/** The recipe with what was changed. */
export function applyEdit(book, form, choices) {
  const { list, id, text = '', row, swaps = [], notes = [], info = {}, said, rules } = form
  if (list === 'info') {
    const changed = Object.fromEntries(Object.entries(info).map(([name, value]) => [name, value.trim()]).filter(([name, value]) => name !== 'title' || value))
    return reviseRecipe(book, { ...typedText(book), ...changed }, { choices })
  }
  if (list === 'heading') return putHeading(book, id, text)
  const known = choicesFor(book, { salts: form.salts }, choices)
  // Where a note stands is only said when it is new or was moved here.
  const noted = (some) => some.map(({ id, kind, text, on, isNew, moved }) => ({ id, kind, text, ...((isNew || moved) && { on }) }))
  if (list === 'whole') return putLine(book, { notes: noted(notes.filter((n) => n.touched)) }, known)
  const there = isThere(book, form)
  // What was read here was weighed with the cups that the recipe had then.
  const now = rulesOf(book.recipes[0])
  const weighed = (one) => (one && rules && JSON.stringify(rules) !== JSON.stringify(now) && one.swap !== 'make' && !fixed.includes(one.reason) ? reweigh(one, { ...now, choices: known }) : one)
  const some = (all) => (there ? all.filter((one) => one.touched) : all)
  return putLine(book, { list, id, text: there && !said ? '' : text, row: there && !said ? undefined : weighed(row), swaps: some(swaps).map((swap) => ({ ...swap, rows: swap.rows?.map(weighed) })), notes: noted(some(notes)) }, known)
}

/** Nothing is in it, such as in a new line that was opened by mistake. */
export const isBlank = (form) => !form.touched || (['ingredients', 'steps'].includes(form.list) && !form.id && !form.text.trim() && !(form.swaps ?? []).some((swap) => swap.text.trim() || swap.make) && !form.notes.some((note) => note.text.trim()))
/** It cannot be saved like this: a line needs words, and a recipe a title. */
export const isShort = (form) => (['ingredients', 'steps'].includes(form.list) && !form.text.trim()) || form.info?.title?.trim() === ''

/**
 * Text of the whole recipe that someone was still typing, `{ text, start }`, after one
 * line of the recipe was changed from the book `old` to `book`. It gets that change
 * too, or it would undo it. When the change does not fit in, the text stays as it
 * is, and saving it says that it replaced a change.
 */
export function carryOver(typing, old, book) {
  const [was, now] = [typedText(old), typedText(book)]
  if (!typing?.text || JSON.stringify(typedText(typing.start ?? old)) !== JSON.stringify(was)) return typing
  const text = { ...typing.text }
  for (const name of Object.keys(now)) {
    if (now[name] === was[name] || text[name] === now[name]) continue
    if (text[name] === was[name]) {
      text[name] = now[name]
      continue
    }
    if (!['ingredients', 'steps'].includes(name)) continue // Typed here too, so that counts.
    const merged = mergeLines(text[name], was[name].split('\n'), now[name].split('\n'))
    if (merged === undefined) return typing
    text[name] = merged
  }
  return { ...typing, text, start: book }
}
function mergeLines(text, was, now) {
  let from = 0
  while (from < was.length && was[from] === now[from]) from++
  let end = 0
  while (end < was.length - from && end < now.length - from && was.at(-1 - end) === now.at(-1 - end)) end++
  const lines = text.split('\n')
  // The changed lines, with the one before them when lines were only added.
  const start = from === was.length - end && from > 0 ? from - 1 : from
  const [old, next] = [was.slice(start, was.length - end), now.slice(start, now.length - end)]
  const places = lines.flatMap((_, i) => (old.length && old.every((line, n) => lines[i + n] === line) ? [i] : []))
  return places.length === 1 ? lines.toSpliced(places[0], old.length, ...next).join('\n') : undefined
}

/** Every ingredient in it that was read, to learn brands from. */
export const rowsOf = ({ row, swaps = [] }) => [row, ...swaps.flatMap((swap) => swap.rows ?? [])].filter(Boolean)
