// Purpose: the recipe format. A book is four lists: recipes, ingredients, steps
// and notes. They are also four tabs of the Google spreadsheet (app/sheet.js), so
// every row is flat apart from marks, size and also.
//
// Rules and pitfalls:
// - `original` is what the book prints. The parts next to it are the source of
//   truth for weights and never change on their own.
// - Rows keep their id when they are edited or moved, because notes point at it.
// - Changing a field here means migrating saved recipes. Add, do not rename.
// - What can be used instead of an ingredient is rows of its own, right behind it:
//   `swap` is "or" for what to use, "and" for what goes with that, and "make" for a
//   recipe, whose title is then in `original`. So they are weighed and scaled
//   like any line. Read them with withSwaps().
// - `link` is the key of that recipe's record. It is missing until the recipe is
//   found, by its title (see app/links.js).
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
  swap: v.optional(v.picklist(['or', 'and', 'make'])),
  link: v.optional(filled),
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

/** Reasons for having no weight that no other cup size changes. */
export const fixed = ['left as written', 'heading', 'a recipe']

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

/** The lines in order, each with what can be used instead: { line, swaps }, where a swap is a list of rows. */
export function withSwaps(rows) {
  const found = []
  for (const row of inOrder(rows)) {
    const swaps = found.at(-1)?.swaps
    if (!row.swap || !swaps) found.push({ line: row, swaps: [] })
    else if (row.swap === 'and' && swaps.length && swaps.at(-1)[0].swap !== 'make') swaps.at(-1).push(row)
    else swaps.push([row])
  }
  return found
}

const lines = (value) => value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)

// "or 2 cups milk + 2 tbsp lemon juice" is one swap of two rows. A sum such as
// "1 cup plus 2 tbsp milk" stays whole. A plus sign is what typedText() puts
// between the parts, so there they may be anything, such as "juice of 1 lemon".
function partsOf(text) {
  const isWhole = (part) => {
    const { quantity, ingredient } = parseLine(part)
    return quantity !== null && Boolean(ingredient)
  }
  const isAmount = (part) => {
    const { quantity, ingredient } = parseLine(part)
    return quantity !== null && !ingredient
  }
  const parts = []
  let from = 0
  for (const m of text.matchAll(/\s+(?:\+\s+(?=\S)|(?:&|and|plus)\s+(?=[\d¼-¾⅐-⅞]))/gi)) {
    const [before, after] = [text.slice(from, m.index), text.slice(m.index + m[0].length)]
    if (m[0].includes('+') ? isAmount(before) : !isWhole(before) || !isWhole(after)) continue
    parts.push(text.slice(from, m.index))
    from = m.index + m[0].length
  }
  return [...parts, text.slice(from)].map((original, i) => ({ swap: i ? 'and' : 'or', original }))
}
// "or make your own" names no recipe.
const makes = /^make:?\s+(?!(?:(?:your|my|our) own|it|them|some|one)\b)(?=\S)/i
function swapsIn(line) {
  const said = line.match(/^or\s+(\S.*)$/i)?.[1]
  if (!said) return []
  return makes.test(said) ? [{ swap: 'make', original: said.replace(makes, '') }] : partsOf(said)
}
const heading = { brand: '', ingredient: '', preparation: '', marks: [] }
const nothingRead = { quantity: null, quantityMax: null, unit: null, size: null, also: null, ...heading }
/** What a line or a part of a swap says and weighs, without its place in the recipe. */
export function readRow({ swap, original }, { choices = noChoices, ...rules }) {
  if (swap === 'make') return { swap, original, ...nothingRead, match: null, grams: null, gramsMax: null, status: 'skipped', reason: 'a recipe' }
  return { ...(swap && { swap }), ...rowOf(parseLine(original, { known: choices.brands }), { ...rules, choices }) }
}
function rowOf({ kind, doubts, ...read }, { choices, ...rules }) {
  // A heading with nothing under it is kept as a line of its own.
  const parts = kind === 'section' ? { ...read, ...heading } : read
  return { ...parts, ...weigh({ kind, doubts, ...parts }, { ...rules, extra: choices.own, pick: pickFor(parts, choices) }) }
}

/** The parts of a swap that is typed with one part per line, as { swap, original }. */
export const swapParts = (text) => lines(text).flatMap((line) => partsOf(line.replace(/^(?:[-•*+]|or\b|and\b|plus\b)\s*(?=\S)|\s*:$/gi, ''))).map((part, i) => ({ ...part, swap: i ? 'and' : 'or' }))

/**
 * The recipe with a swap put on the line `on`: `text` has what to use, one part
 * per line, and `make` is a recipe to make it with, { title, link }. It takes the
 * place of the swap that starts with the row `was`, if there is one. Without
 * text and recipe that one is only removed. `rows` are parts that were read, and
 * maybe corrected, before.
 */
export function putSwap(book, on, { text = '', make, was, rows: read = [] }, choices = noChoices) {
  const rules = rulesOf(book.recipes[0])
  const options = { ...rules, choices: withMatches(choices, book.ingredients) }
  const fresh = [...swapParts(text), ...(make ? [{ swap: 'make', original: make.title }] : [])]
  const rows = withSwaps(book.ingredients).flatMap(({ line, swaps }) => {
    if (line.id !== on) return [line, ...swaps.flat()]
    const at = swaps.findIndex(([first]) => first.id === was)
    // What reads the same keeps its row, with the weight someone chose for it.
    const old = [...read, ...(at < 0 ? [] : swaps[at])]
    // The first row keeps its id, so that a swap can be found again after Undo.
    const taken = new Set(book.ingredients.filter((row) => !swaps[at]?.includes(row)).map((row) => row.id))
    const idFor = (...ids) => {
      const id = ids.find((one) => one && !taken.has(one)) ?? newId()
      taken.add(id)
      return id
    }
    const added = fresh.map((part, i) => {
      const same = old.find((row) => row.original === part.original && (row.swap === 'make') === (part.swap === 'make'))
      if (same) old.splice(old.indexOf(same), 1)
      return { ...readRow(part, options), ...same, id: i ? idFor(same?.id) : idFor(was, same?.id), swap: part.swap, ...(part.swap === 'make' && { link: make.link || undefined }), recipeId: line.recipeId, section: line.section }
    })
    return [line, ...swaps.toSpliced(at < 0 ? swaps.length : at, at < 0 ? 0 : 1, added).flat()]
  })
  return { ...book, ingredients: rows.map((row, i) => ({ ...row, order: i + 1 })) }
}

const numbered = (rows) => rows.map((row, i) => ({ ...row, order: i + 1 }))
const isTitle = (row) => row.reason === 'heading'

/**
 * The recipe with one line changed, or with new ones at the end when no line has
 * this `id`. Only what is given changes, so that the rest of the line stays as
 * another tab or device left it.
 * - `list` is "ingredients" or "steps". Without it, the notes are about the whole recipe.
 * - `text` is what it says now. More lines in it become new lines after it.
 * - `row` is an ingredient that was read, and maybe corrected, before.
 * - `swaps` are for putSwap(), and `notes` are { id, kind, text }, for the whole recipe also `on`.
 *   Without text they are removed.
 */
export function putLine(book, { list, id, text = '', row, swaps = [], notes = [] }, choices = noChoices) {
  const [recipe] = book.recipes
  const matched = withMatches(choices, book.ingredients)
  matched.salts = { ...matched.salts, ...choices.salts }
  const [first, ...more] = lines(text)
  let next = book
  let on = id
  if (list === 'steps') {
    const steps = inOrder(book.steps)
    const at = steps.findIndex((step) => step.id === id)
    const near = at < 0 ? steps.at(-1) : steps[at]
    const added = (at < 0 ? lines(text) : more).map((step) => ({ id: newId(), recipeId: recipe.id, section: near?.section ?? '', text: step }))
    if (at < 0) on = added[0]?.id
    else if (first) steps[at] = { ...near, text: first }
    next = { ...book, steps: numbered(steps.toSpliced(at < 0 ? steps.length : at + 1, 0, ...added)) }
  }
  if (list === 'ingredients') {
    const groups = withSwaps(book.ingredients)
    const at = groups.findIndex(({ line }) => line.id === id)
    const last = at < 0 ? groups.at(-1)?.line : groups[at].line
    const { measures, kind } = recipe
    // Under a line of its own, or "or 1 cup milk" would not be read as a swap of the line above.
    const typed = (some) => (some.length ? makeRecipe({ title: 'x', measures, kind, ingredients: ['x', ...some].join('\n') }, { choices: matched }).ingredients.slice(1) : [])
    const fresh = typed(at < 0 ? lines(text) : more)
    // A heading that got its first line is no longer a line itself.
    const opens = at < 0 && last && isTitle(last) && fresh.length > 0 && !fresh[0].section && !isTitle(fresh[0])
    const section = opens ? parseLine(last.original).ingredient : last?.section ?? ''
    // Without a line above, "or" is only how the line starts.
    const lone = !last || opens ? fresh.findIndex((r) => !r.swap) : 0
    const added = fresh.map(({ swap, ...r }, i) => ({ ...r, ...(swap && lone >= 0 && i >= lone && { swap }), recipeId: recipe.id, section: r.section || section }))
    const read = (original) => (row?.original === original ? row : readRow({ original }, { ...rulesOf(recipe), choices: matched }))
    if (at < 0) {
      if (added[0] && row?.original === added[0].original) added[0] = { ...row, id: added[0].id, recipeId: recipe.id, section: added[0].section }
      on = added.find((r) => !r.swap)?.id ?? (added.length ? last.id : undefined)
    } else if (first && (row || first !== last.original)) groups[at] = { ...groups[at], line: { ...read(first), id, recipeId: recipe.id, section: last.section } }
    const rows = ({ line, swaps }) => [line, ...swaps.flat()]
    const all = at < 0 ? [...groups.slice(0, opens ? -1 : undefined).flatMap(rows), ...added] : [...groups.slice(0, at + 1).flatMap(rows), ...added, ...groups.slice(at + 1).flatMap(rows)]
    next = { ...book, ingredients: numbered(all) }
    if (on) for (const swap of swaps) next = putSwap(next, on, swap, matched)
  }
  if (list && !on) return next
  const kept = [...next.notes]
  for (const { id: noteId, kind, text: said, on: whole } of notes) {
    const found = kept.findIndex((n) => n.id === noteId)
    const note = { id: noteId, recipeId: recipe.id, on: list ? on : whole ?? (whole === null ? null : kept[found]?.on ?? null), kind, text: said.trim() }
    if (note.text) kept.splice(found < 0 ? kept.length : found, found < 0 ? 0 : 1, note)
    else if (found >= 0) kept.splice(found, 1)
  }
  return { ...next, notes: settleNotes(kept, next) }
}

/** The recipe without this line and its swaps. Its notes move to the end. */
export function dropLine(book, list, id) {
  const rows = list === 'steps' ? inOrder(book.steps).filter((step) => step.id !== id) : withSwaps(book.ingredients).filter(({ line }) => line.id !== id).flatMap(({ line, swaps }) => [line, ...swaps.flat()])
  const next = { ...book, [list]: numbered(rows) }
  return { ...next, notes: settleNotes(book.notes, next) }
}

/** The recipe with another name for the heading above the line `id`. Without a name it is gone. */
export function putHeading(book, id, name) {
  const rows = inOrder(book.ingredients)
  const at = rows.findIndex((row) => row.id === id)
  if (at < 0) return book
  const end = rows.findIndex((row, i) => i > at && row.section !== rows[at].section)
  const section = name.trim().replace(/\s+/g, ' ').replace(/\s*:$/, '')
  return { ...book, ingredients: rows.map((row, i) => (i >= at && (end < 0 || i < end) ? { ...row, section } : row)) }
}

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
  let last = false // whether there is a line above that a swap can belong to
  const add = (row) => rows.push({ id: newId(), recipeId: recipe.id, order: rows.length + 1, section, ...row })
  const typed = lines(ingredients).map((line) => parseLine(line, { known: choices.brands }))
  const options = { ...rulesOf(recipe), choices }
  typed.forEach((line, i) => {
    const isHeading = line.kind === 'section'
    const swaps = last && !isHeading ? swapsIn(line.original) : []
    if (swaps.length) return swaps.forEach((part) => add(readRow(part, options)))
    last = !isHeading
    if (isHeading) {
      const next = typed[i + 1]
      if (next && next.kind !== 'section') return (section = line.ingredient)
    }
    add(rowOf(line, options))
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
  const said = ([first, ...more]) => `or ${first.swap === 'make' ? 'make ' : ''}${[first, ...more].map((row) => row.original).join(' + ')}`
  const typed = withSwaps(ingredients).flatMap(({ line, swaps }, i, all) => {
    const before = all[i - 1]?.line
    const heading = line.section && (line.section !== before?.section || before.reason === 'heading') ? [`${line.section}:`] : []
    return [...heading, line.original, ...swaps.map(said)]
  })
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
// Of `kindOf`, only the same kind is ever matched.
function matchRows(rows, old, textOf, kindOf = () => '') {
  const left = new Set(old)
  const found = new Map()
  const take = (row, was) => was && left.delete(was) && found.set(row, was)
  const same = (row, was) => textOf(was) === textOf(row) && kindOf(was) === kindOf(row)
  for (const row of rows) take(row, [...left].find((was) => same(row, was) && was.section === row.section))
  for (const row of rows) if (!found.has(row)) take(row, [...left].find((was) => same(row, was)))
  const pairs = rows.filter((row) => !found.has(row)).flatMap((row) => [...left].map((was) => ({ row, was, score: kindOf(row) === kindOf(was) ? likeness(textOf(row), textOf(was)) : 0 })))
  for (const { row, was, score } of pairs.sort((a, b) => b.score - a.score)) if (score >= 0.5 && left.has(was) && !found.has(row)) take(row, was)
  return found
}

/** Notes whose line is gone move to the end of the recipe. */
export function settleNotes(notes, { ingredients, steps }) {
  const ids = new Set([...ingredients, ...steps].map((row) => row.id))
  return notes.map((note) => (isWhole(note) || ids.has(note.on) ? note : { ...note, on: null }))
}

// In recipes from before there were swaps, "or 2 cups milk" was a line that could
// have notes. A swap cannot, so they go to the line that it belongs to.
function lineBefore(id, old, rows) {
  const said = old.find((row) => row.id === id && !row.swap)?.original.match(/^or\s+(.*)$/i)?.[1]
  if (!said || rows.some((row) => row.id === id)) return undefined
  const at = rows.findIndex((row) => row.swap && row.original === swapsIn(`or ${said}`)[0]?.original)
  return rows.slice(0, Math.max(at, 0)).findLast((row) => !row.swap)?.id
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
  const lineOf = matchRows(next.ingredients, old.ingredients, (line) => line.original, (line) => line.swap ?? '')
  const stepOf = matchRows(next.steps, old.steps, (step) => step.text)
  const ingredients = next.ingredients.map((line) => {
    const before = lineOf.get(line)
    if (!before) return { ...line, recipeId: was.id }
    if (before.original !== line.original) return { ...line, recipeId: was.id, id: before.id }
    const kept = { ...before, order: line.order, section: line.section }
    const sameCups = (recipe.measures === was.measures && isDrink(recipe) === isDrink(was)) || fixed.includes(kept.reason)
    return sameCups ? kept : reweigh(kept, { ...rulesOf(recipe), choices: options.choices })
  })
  const steps = next.steps.map((step) => ({ ...step, recipeId: was.id, id: stepOf.get(step)?.id ?? step.id, section: stepOf.get(step)?.section ?? '' }))
  const notes = old.notes.map((note) => ({ ...note, on: lineBefore(note.on, old.ingredients, ingredients) ?? note.on }))
  return { recipes: [recipe], ingredients, steps, notes: settleNotes(notes, { ingredients, steps }) }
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
    // Recipes from before this was fixed can have a preparation inside another mark.
    const mayOverlap = (a, b) => a.start <= b.start && [a, b].some((m) => m.part === 'preparation')
    const inOrder = marks.every((m, i) => m.start >= 0 && m.end > m.start && m.end <= original.length && (!i || m.start >= marks[i - 1].end || mayOverlap(marks[i - 1], m)))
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
