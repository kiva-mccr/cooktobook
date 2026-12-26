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
import { withMatches } from '../engine/check.js'
import { newId, putHeading, putLine, readRow, reviseRecipe, rulesOf, swapParts, typedText, withSwaps } from '../engine/recipe.js'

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
  const { list, id, text = '', row, swaps = [], notes = [], info = {}, said } = form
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
  // Nothing to put it on: a line without words is not a line.
  if (!there && !text.trim()) return book
  const some = (all) => (there ? all.filter((one) => one.touched) : all)
  return putLine(book, { list, id, text: there && !said ? '' : text, row: there && !said ? undefined : row, swaps: some(swaps), notes: noted(some(notes)) }, known)
}

/** Every ingredient in it that was read, to learn brands from. */
export const rowsOf = ({ row, swaps = [] }) => [row, ...swaps.flatMap((swap) => swap.rows ?? [])].filter(Boolean)
