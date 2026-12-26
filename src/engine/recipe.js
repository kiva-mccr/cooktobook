// Purpose: the recipe format. A book is four lists: recipes, ingredients, steps
// and notes. They are also four tabs of the Google spreadsheet (app/sheet.js), so
// every row is flat apart from marks, size and also.
//
// Rules and pitfalls:
// - `original` is what the book prints. The parts next to it are the source of
//   truth for weights and never change on their own.
// - Rows keep their id when they are edited or moved, because notes point at it.
// - Changing a field here means migrating saved recipes. Add, do not rename.
import * as v from 'valibot'
import { noChoices, pickFor, reweigh, withMatches } from './check.js'
import { parseLine } from './parse-line.js'
import { measureNames, weigh } from './weigh.js'

const text = v.string()
const filled = v.pipe(text, v.trim(), v.nonEmpty('must not be empty'))
const amount = v.nullable(v.pipe(v.number(), v.finite(), v.minValue(0)))
const order = v.pipe(v.number(), v.integer(), v.minValue(1))
const measure = v.nullable(v.strictObject({ quantity: v.pipe(v.number(), v.finite(), v.gtValue(0)), unit: filled }))

const Recipe = v.strictObject({
  id: filled,
  title: filled,
  intro: text,
  category: text,
  yield: text,
  prepTime: text,
  cookTime: text,
  source: text,
  measures: v.picklist(measureNames),
  kind: v.optional(v.picklist(['food', 'drink'])), // missing in recipes from before there were drinks
  photo: text, // reserved
})

const Ingredient = v.strictObject({
  id: filled,
  recipeId: filled,
  order,
  section: text,
  original: filled,
  quantity: amount,
  quantityMax: amount,
  unit: v.nullable(filled),
  size: measure,
  also: measure,
  brand: v.optional(text), // missing in lines from before there were brands
  ingredient: text,
  preparation: text,
  marks: v.array(v.strictObject({ part: v.picklist(['quantity', 'unit', 'brand', 'ingredient', 'preparation']), start: v.pipe(v.number(), v.integer()), end: v.pipe(v.number(), v.integer()) })),
  match: v.nullable(filled), // the table entry it was weighed with
  grams: amount,
  gramsMax: amount,
  status: v.picklist(['weighed', 'given', 'poured', 'skipped', 'flagged']), // poured: in a drink, has millilitres and no weight
  reason: text, // why there is no weight
})

const Step = v.strictObject({ id: filled, recipeId: filled, order, section: text, text: filled })

const Note = v.strictObject({
  id: filled,
  recipeId: filled,
  on: v.nullable(filled), // the id of an ingredient or step. About the whole recipe: 'top' above the ingredients, null at the end
  kind: v.picklist(['story', 'tip', 'warning']),
  text: filled,
})

const Book = v.strictObject({ recipes: v.array(Recipe), ingredients: v.array(Ingredient), steps: v.array(Step), notes: v.array(Note) })

/** The fields of each list, for the spreadsheet. */
export const fields = { recipes: Recipe.entries, ingredients: Ingredient.entries, steps: Step.entries, notes: Note.entries }

/** Whether a note is about the whole recipe, and not on one line. */
export const isWhole = ({ on }) => on === null || on === 'top'

export const isDrink = (recipe) => recipe.kind === 'drink'
/** What weigh() has to know about a recipe. */
export const rulesOf = (recipe) => ({ measures: recipe.measures, drink: isDrink(recipe) })

export const newId = () => crypto.randomUUID().slice(0, 8)
export const slug = (title) =>
  title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\d]+/gu, '-')
    .replace(/^-|-$/g, '') || newId()

export function freeId(wanted, taken) {
  let id = wanted
  for (let n = 2; taken.includes(id); n++) id = `${wanted}-${n}`
  return id
}

/** A copy of the rows in their order. Notes have none, and stay as they are. */
export const inOrder = (rows) => [...rows].sort((a, b) => a.order - b.order || 0)

const lines = (value) => value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)

/**
 * Turns typed text into rows. `taken` are the recipe ids already in use, and
 * `choices` the matches the user picked by hand (see check.js).
 */
export function makeRecipe({ title, ingredients = '', steps = '', ...details }, { taken = [], choices = noChoices } = {}) {
  const id = freeId(slug(title), taken)
  const recipe = { id, title, intro: '', category: '', yield: '', prepTime: '', cookTime: '', source: '', measures: 'us', kind: 'food', photo: '', ...details }
  if (!measureNames.includes(recipe.measures)) throw new Error(`Unknown measures "${recipe.measures}". Use one of: ${measureNames.join(', ')}.`)
  const rows = []
  let section = ''
  const typed = lines(ingredients).map((line) => parseLine(line, { known: choices.brands }))
  typed.forEach(({ kind, doubts, ...parts }, i) => {
    if (kind === 'section') {
      const next = typed[i + 1]
      if (next && next.kind !== 'section') return (section = parts.ingredient)
      // A heading with nothing under it is kept as a line of its own.
      Object.assign(parts, { brand: '', ingredient: '', preparation: '', marks: [] })
    }
    rows.push({ id: newId(), recipeId: recipe.id, order: rows.length + 1, section, ...parts, ...weigh({ kind, doubts, ...parts }, { ...rulesOf(recipe), extra: choices.own, pick: pickFor(parts, choices) }) })
  })
  return {
    recipes: [recipe],
    ingredients: rows,
    steps: lines(steps).map((step, i) => ({ id: newId(), recipeId: recipe.id, order: i + 1, section: '', text: step })),
    notes: [],
  }
}

/** The text a recipe was typed as, for editing it. */
export function typedText({ recipes: [recipe], ingredients, steps }) {
  const { id, photo, ...details } = recipe
  const typed = inOrder(ingredients).flatMap((line, i, all) => (line.section && (line.section !== all[i - 1]?.section || all[i - 1].reason === 'heading') ? [`${line.section}:`, line.original] : [line.original]))
  return { ...details, ingredients: typed.join('\n'), steps: inOrder(steps).map((step) => step.text).join('\n') }
}

// Words that say nothing about which line it is.
const common = new Set('a an the and or for at to in on of it with until then minute minutes min hour hours cup cups tsp tbsp teaspoon teaspoons tablespoon tablespoons oz lb'.split(' '))
const wordsOf = (text) => new Set((text.toLowerCase().match(/\p{L}+/gu) ?? []).filter((word) => !common.has(word)))
function likeness(a, b) {
  const [x, y] = [wordsOf(a), wordsOf(b)]
  const shared = [...x].filter((word) => y.has(word)).length
  // "flour" is still the same line as "all-purpose flour, sifted".
  if (shared && shared === Math.min(x.size, y.size)) return 0.9
  return shared / new Set([...x, ...y]).size || 0
}
// Finds the old row for each new one: the same text in the same section, then
// the same text, then the most alike.
function matchRows(rows, old, textOf) {
  const left = new Set(old)
  const found = new Map()
  const take = (row, was) => was && left.delete(was) && found.set(row, was)
  const same = (row, was) => textOf(was) === textOf(row)
  for (const row of rows) take(row, [...left].find((was) => same(row, was) && was.section === row.section))
  for (const row of rows) if (!found.has(row)) take(row, [...left].find((was) => same(row, was)))
  const pairs = rows.filter((row) => !found.has(row)).flatMap((row) => [...left].map((was) => ({ row, was, score: likeness(textOf(row), textOf(was)) })))
  for (const { row, was, score } of pairs.sort((a, b) => b.score - a.score)) if (score >= 0.5 && left.has(was) && !found.has(row)) take(row, was)
  return found
}

/** Notes whose line is gone move to the end of the recipe. */
export function settleNotes(notes, { ingredients, steps }) {
  const ids = new Set([...ingredients, ...steps].map((row) => row.id))
  return notes.map((note) => (isWhole(note) || ids.has(note.on) ? note : { ...note, on: null }))
}

/**
 * The recipe after its text was edited. Lines that read the same keep their
 * parts and weight. Edited lines keep their id, so their notes stay with them;
 * a note whose line is gone moves to the end.
 */
export function reviseRecipe(old, typed, { choices = noChoices, ...rest } = {}) {
  const options = { ...rest, choices: withMatches(choices, old.ingredients) }
  const next = makeRecipe(typed, options)
  const [was] = old.recipes
  const recipe = { ...next.recipes[0], id: was.id, photo: was.photo }
  const lineOf = matchRows(next.ingredients, old.ingredients, (line) => line.original)
  const stepOf = matchRows(next.steps, old.steps, (step) => step.text)
  const ingredients = next.ingredients.map((line) => {
    const before = lineOf.get(line)
    if (!before) return { ...line, recipeId: was.id }
    if (before.original !== line.original) return { ...line, recipeId: was.id, id: before.id }
    const kept = { ...before, order: line.order, section: line.section }
    const sameCups = (recipe.measures === was.measures && isDrink(recipe) === isDrink(was)) || ['left as written', 'heading'].includes(kept.reason)
    return sameCups ? kept : reweigh(kept, { ...rulesOf(recipe), choices: options.choices })
  })
  const steps = next.steps.map((step) => ({ ...step, recipeId: was.id, id: stepOf.get(step)?.id ?? step.id, section: stepOf.get(step)?.section ?? '' }))
  return { recipes: [recipe], ingredients, steps, notes: settleNotes(old.notes, { ingredients, steps }) }
}

/** Lists everything wrong with a book in plain words. Empty means it is fine. */
export function checkBook(book) {
  const { success, issues } = v.safeParse(Book, book)
  if (!success) return issues.map((issue) => `${v.getDotPath(issue) ?? 'book'}: ${issue.message}`)

  const problems = []
  const ids = new Set()
  for (const row of [...book.recipes, ...book.ingredients, ...book.steps, ...book.notes]) {
    if (ids.has(row.id)) problems.push(`The id "${row.id}" is used twice.`)
    ids.add(row.id)
  }
  const recipes = new Set(book.recipes.map((r) => r.id))
  const lineOf = new Map([...book.ingredients, ...book.steps].map((row) => [row.id, row.recipeId]))
  for (const row of [...book.ingredients, ...book.steps, ...book.notes]) {
    if (!recipes.has(row.recipeId)) problems.push(`"${row.original ?? row.text}" belongs to a recipe that does not exist.`)
  }
  for (const note of book.notes) {
    if (!isWhole(note) && lineOf.get(note.on) !== note.recipeId) problems.push(`The note "${note.text}" points at a line that is not in its recipe.`)
  }
  for (const { original, marks, status, grams, gramsMax, quantity, quantityMax } of book.ingredients) {
    const inOrder = marks.every((m, i) => m.start >= (marks[i - 1]?.end ?? 0) && m.end > m.start && m.end <= original.length)
    if (!inOrder) problems.push(`The marks on "${original}" do not fit the line.`)
    if (['weighed', 'given'].includes(status) !== (grams !== null)) problems.push(`"${original}" is ${status} but ${grams === null ? 'has no' : 'has a'} weight.`)
    if ((gramsMax !== null && !(gramsMax >= grams)) || (quantityMax !== null && !(quantityMax >= quantity))) problems.push(`The range on "${original}" is upside down.`)
  }
  for (const list of [book.ingredients, book.steps]) {
    const places = list.map((row) => `${row.recipeId} ${row.order}`)
    for (const row of list.filter((_, i) => places.indexOf(places[i]) !== i)) problems.push(`"${row.original ?? row.text}" has the same place as another line.`)
  }
  return problems
}
