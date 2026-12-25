// Purpose: the recipe format. A book is four lists: recipes, ingredients, steps
// and notes. They are also the four tabs of the future Google spreadsheet, so
// every row is flat apart from marks, size and also.
//
// Rules and pitfalls:
// - `original` is what the book prints. The parts next to it are the source of
//   truth for weights and never change on their own.
// - Rows keep their id when they are edited or moved, because notes point at it.
// - Changing a field here means migrating saved recipes. Add, do not rename.
import * as v from 'valibot'
import { parseLine } from './parse-line.js'
import { measureNames, weigh } from './weigh.js'

const text = v.string()
const filled = v.pipe(text, v.trim(), v.nonEmpty('must not be empty'))
const amount = v.nullable(v.pipe(v.number(), v.finite(), v.minValue(0)))
const order = v.pipe(v.number(), v.integer(), v.minValue(1))
const measure = v.nullable(v.strictObject({ quantity: v.number(), unit: filled }))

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
  ingredient: text,
  preparation: text,
  marks: v.array(v.strictObject({ part: v.picklist(['quantity', 'unit', 'ingredient', 'preparation']), start: v.number(), end: v.number() })),
  match: v.nullable(filled), // the table entry it was weighed with
  grams: amount,
  gramsMax: amount,
  status: v.picklist(['weighed', 'given', 'skipped', 'flagged']),
  reason: text, // why there is no weight
})

const Step = v.strictObject({ id: filled, recipeId: filled, order, section: text, text: filled })

const Note = v.strictObject({
  id: filled,
  recipeId: filled,
  on: v.nullable(filled), // the id of an ingredient or step, or null for the whole recipe
  kind: v.picklist(['story', 'tip', 'warning']),
  text: filled,
})

const Book = v.strictObject({ recipes: v.array(Recipe), ingredients: v.array(Ingredient), steps: v.array(Step), notes: v.array(Note) })

const newId = () => crypto.randomUUID().slice(0, 8)
const slug = (title) =>
  title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\d]+/gu, '-')
    .replace(/^-|-$/g, '') || newId()

const lines = (value) => value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)

/** Turns typed text into rows. `options` are those of weigh(). */
export function makeRecipe({ title, ingredients = '', steps = '', ...details }, options = {}) {
  const recipe = { id: slug(title), title, intro: '', category: '', yield: '', prepTime: '', cookTime: '', source: '', measures: 'us', photo: '', ...details }
  const rows = []
  let section = ''
  for (const line of lines(ingredients)) {
    const { kind, doubts, ...parts } = parseLine(line)
    if (kind === 'section') section = parts.ingredient
    else rows.push({ id: newId(), recipeId: recipe.id, order: rows.length + 1, section, ...parts, ...weigh({ kind, doubts, ...parts }, { ...options, measures: recipe.measures }) })
  }
  return {
    recipes: [recipe],
    ingredients: rows,
    steps: lines(steps).map((step, i) => ({ id: newId(), recipeId: recipe.id, order: i + 1, section: '', text: step })),
    notes: [],
  }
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
    if (note.on !== null && lineOf.get(note.on) !== note.recipeId) problems.push(`The note "${note.text}" points at a line that is not in its recipe.`)
  }
  for (const { original, marks } of book.ingredients) {
    if (marks.some((m) => m.start < 0 || m.end <= m.start || m.end > original.length)) problems.push(`The marks on "${original}" do not fit the line.`)
  }
  return problems
}
