// Notes: share.js.md
import { allUnits } from '../engine/parse-line.js'
import { isPourUnit } from '../engine/pour.js'
import { checkBook, freeId, inOrder, isWhole, newId, slug } from '../engine/recipe.js'

const version = 3 // 2: notes at the top, 3: swaps
const most = 1_000_000 // bytes

async function through(bytes, stream) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader()
  const parts = []
  let size = 0
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    size += next.value.length
    if (size > most) {
      reader.cancel().catch(() => {})
      throw new Error('Too large')
    }
    parts.push(next.value)
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer())
}

// Units the app cannot count with would stop the page when the batch size changes.
const isUnit = (unit) => unit == null || Object.hasOwn(allUnits, unit)
const canCount = ({ unit, size, also, status }) => [unit, size?.unit, also?.unit].every(isUnit) && (status !== 'poured' || isPourUnit(unit))

export const brokenLink = 'This link is not complete. Ask for it again, and copy all of it.'
const bare = ({ id, recipeId, order, link, ...row }) => row

/** One recipe without its ids, ready to send. */
export function toPlain(book, { stories = false } = {}) {
  const [{ id, photo, ...recipe }] = book.recipes
  const [ingredients, steps] = [inOrder(book.ingredients), inOrder(book.steps)]
  const places = [...ingredients, ...steps].map((row) => row.id)
  const notes = book.notes
    .filter((n) => stories || n.kind !== 'story')
    .map((n) => ({ on: isWhole(n) ? n.on : places.indexOf(n.on), kind: n.kind, text: n.text }))
  return {
    version: ingredients.some((row) => row.swap) ? version : 2,
    recipe,
    ingredients: ingredients.map(bare),
    steps: steps.map(bare),
    notes,
  }
}

/** That recipe as a book of its own again. `taken` are the recipe ids in use. */
export function fromPlain(data, taken = []) {
  if (data?.version > version) throw new Error('This was shared by a newer CookToBook. Reload the page and try again.')
  try {
    const recipeId = freeId(slug(data.recipe.title), taken)
    const rows = (list) => list.map((row, i) => ({ ...row, id: newId(), recipeId, order: i + 1 }))
    const [ingredients, steps] = [rows(data.ingredients), rows(data.steps)]
    const places = [...ingredients, ...steps]
    const book = {
      recipes: [{ ...data.recipe, id: recipeId, photo: '' }],
      ingredients,
      steps,
      notes: data.notes.map((n) => ({ id: newId(), recipeId, on: isWhole(n) ? n.on : places[n.on].id, kind: n.kind, text: n.text })),
    }
    if (!checkBook(book).length && ingredients.every(canCount)) return book
  } catch {}
  throw new Error('This recipe cannot be read from the link.')
}

/** The recipe as text for a link. Fails when a friend could not open it. */
export async function pack(book, options) {
  const bytes = await through(new TextEncoder().encode(JSON.stringify(toPlain(book, options))), new CompressionStream('deflate-raw'))
  const packed = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
  await unpack(packed)
  return packed
}

/** The recipe in a link, as fromPlain() gives it. */
export async function unpack(packed, taken) {
  let data
  try {
    const bytes = Uint8Array.from(
      atob(
        packed
          .replace(/[^\w-]+$/, '')
          .replace(/-/g, '+')
          .replace(/_/g, '/'),
      ),
      (c) => c.charCodeAt(0),
    )
    data = JSON.parse(new TextDecoder().decode(await through(bytes, new DecompressionStream('deflate-raw'))))
  } catch {
    throw new Error(brokenLink)
  }
  return fromPlain(data, taken)
}
