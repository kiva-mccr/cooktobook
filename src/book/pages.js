// Purpose: turns saved recipes into what the book prints: chapters, lines with
// their weights, indexes and the measuring page. No typesetting here.
//
// Rules and pitfalls:
// - The original line is printed as typed, with the weight added after the
//   amount. The only change is that "1/2" becomes "½".
// - Grams typed by the cook are already in the line, so nothing is added there,
//   unless they are for one of several: "2 (400 g) cans" gets 800 g.
//   Ounces do get grams: "1 cup (8 oz) cream cheese".
// - `units` can leave out the amount as typed ("240 g flour") or what is beside it
//   ("2 cups flour"). A line that has only one of the two prints that one.
//   Nothing here changes the saved line.
// - Someone who weighs in ounces gets them beside typed grams too, and none beside
//   typed ounces. Under half an ounce the line stays as typed.
// - What is beside the amount is in `grams`, also when it is ounces or millilitres.
// - With the usual units a page must stay exactly the same, key by key: binder.js
//   compares it with what was printed. So `alone` is only there when it is true.
//   The same goes for `rtl`, for a recipe that is mostly in Hebrew or Arabic.
// - Temperatures and sizes in the ingredients, method, notes and intro go through
//   `wordsOf`, which also puts signs around what it worked out (engine/metric.js).
// - The index uses the cook's own words, because one table entry covers several
//   foods: "active dry yeast" is weighed as "instant yeast".
// - `only` prints a few sheets of a binder (see src/app/binder.js). Its contents
//   and measuring lists come from there, because the binder may still hold an
//   older sheet of a recipe.
// - A chapter's `opener` is the page before it: null for none, or the recipes it
//   lists. In a binder that list is the chapter's contents sheet, so it is then
//   not in `contents` too.
// - What can be used instead is in `swaps` of its line, which is only there when
//   there is something. A linked recipe has the id `to` (see wholeBook in
//   app/store.js) when it is in this book, and otherwise prints as only a title.
//   The index leaves swaps out.
// - `batch` prints one recipe on its own, for that many batches. A book never
//   holds scaled recipes, and nothing about batches may show in what a book
//   prints: binder.js would take every sheet for changed. So `baking`, the box
//   under the baking step, is only there for a batch.
import * as v from 'valibot'
import { bakingFor } from '../engine/baking.js'
import { from, scaleOf, to, withMetric } from '../engine/metric.js'
import { formatMl, formatOz, isMetricPour, isPourUnit, toMl } from '../engine/pour.js'
import { inOrder, isDrink, rulesOf, withSwaps } from '../engine/recipe.js'
import { scaleStep } from '../engine/scale-step.js'
import { formatNumber, scaleLine, spoonFlags } from '../engine/scale.js'
import { formatWeight, measureNames } from '../engine/weigh.js'
import { isRightToLeft } from './letters.js'
import { Style, Units, usualUnits } from './style.js'

export { Units, usualUnits }

export const sectionKinds = ['none', 'name', 'list']

const text = v.optional(v.string(), '')
const Options = v.strictObject({
  title: v.optional(v.pipe(v.string(), v.trim(), v.nonEmpty('must not be empty')), 'Recipes'),
  subtitle: text,
  date: text,
  style: v.optional(Style, 'kitchen-legible'),
  paper: v.optional(v.picklist(['us-letter', 'a4']), 'us-letter'),
  // A binder has no page numbers, because its pages are added and swapped.
  binding: v.optional(v.picklist(['bound', 'binder']), 'bound'),
  // The page before each chapter: only its name, or also a list of its recipes.
  sections: v.optional(v.picklist(sectionKinds), 'none'),
  notes: v.optional(v.array(v.picklist(['story', 'tip', 'warning'])), ['story', 'tip', 'warning']),
  // Leave out for the whole book. An empty list leaves that part out.
  only: v.optional(
    v.strictObject({
      recipes: v.array(v.string()), // ids
      contents: v.array(v.strictObject({ name: v.string(), titles: v.array(v.string()) })),
      sections: v.optional(v.array(v.string()), []), // chapters that need a page with only their name
      measuring: v.array(v.object({ title: v.string(), measures: v.picklist(measureNames), kind: v.optional(v.string()) })),
      index: v.array(v.string()), // ids
    }),
  ),
  units: v.optional(Units, usualUnits),
  batch: v.optional(v.pipe(v.number(), v.minValue(0.1), v.maxValue(20))),
})

const signs = { '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾', '1/5': '⅕', '2/5': '⅖', '3/5': '⅗', '4/5': '⅘', '1/6': '⅙', '5/6': '⅚', '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞' }
const signed = (typed, a, b) => signs[`${a}/${b}`] ?? typed
/**
 * "1 1/2 cups" becomes "1½ cups". Dates and other fractions stay as typed. The
 * space stays in "2 1/2-inch pieces", which can mean two pieces of half an inch.
 */
export const withFractions = (line) =>
  line
    .replace(/(?<![\d/⁄.,])(\d)[/⁄](\d)(?![\d/⁄]|[.,]\d)/g, signed)
    .replace(/(?<![\d/⁄.,-])(\d\d?)-(?=[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])/g, '$1')
    .replace(/(?<![\d/⁄.,-])(\d\d?)[ \t]+(?=[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞](?!\s*-|\s*(?:oz|ounces?|lbs?|pounds?|inch|inches|in|cm|["”″])(?![a-z])))/gi, '$1')

/**
 * How the words of one recipe are shown. `rows` are all of its lines, steps and notes.
 * The intro and the facts use `measured`, because they keep "1/2" as typed.
 */
export function wordsOf(recipe, rows, { oven } = usualUnits) {
  const scale = scaleOf([recipe.intro, ...rows.map((row) => row.original ?? row.text)])
  // Drinks have no choice for it on their page.
  const measured = (text) => withMetric(text, isDrink(recipe) ? undefined : oven, scale)
  const words = (text) => withFractions(measured(text))
  /** The same for a line from batchLine(). */
  const inLine = (line) => ({ ...line, before: words(line.before), after: words(line.after) })
  /** The same for a step from batchStep(). */
  const inStep = ({ text, flag }) => ({ text: words(text), ...(flag && { flag: words(flag) }) })
  return { measured, words, inLine, inStep }
}

export const { compare: byName } = new Intl.Collator('en', { sensitivity: 'base', numeric: true })

const typedGrams = /\d\s*(?:g|gr|gm|gms|grams?|kg|kilos?|kilograms?)(?![\p{L}\d])/iu
const typedOunces = /[\d¼-¾⅐-⅞][\s-]*(?:oz|ozs|ounces?|lbs?|pounds?|#)(?![\p{L}\d])/iu
// What belongs to the amount after its unit: "tsp.", "/240 ml", "(8 oz)", and
// the bracket that closes "tahini (1 c)".
const rest = /^\.?(?:\s*\/\s*[\d.,/⁄\s½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]+(?:fl\.?\s?)?[a-z]+\.?)?(\s*\([^)]*\))?\)?/i

// "(8 oz)", but not "(8 oz, softened)".
const onlyAmount = /^\s*\((?:(?:about|approximately|or)\s+)?[\d.,/⁄\s½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞–-]+[a-z]+(?: [a-z]+)?\.?\)$/i

// Puts the weight or the other measure beside the amount, or in its place.
function inUnits({ before, grams, after, ...line }, lead, show) {
  if (!grams || show === 'both') return { ...line, before, grams, after }
  if (show === 'typed') return { ...line, before: before + after, grams: null, after: '' }
  // "honey (1 c)" becomes "honey (339 g)".
  const closing = /\(\s*$/.test(lead) && before.endsWith(')') ? ')' : ''
  return { ...line, before: withFractions(lead).trimEnd(), grams, after: closing + after, alone: true }
}

function beside({ status, unit, quantity, quantityMax }, by, measures) {
  if (status !== 'poured') return null
  const format = isMetricPour(unit) ? formatOz : formatMl
  const [low, high] = [quantity, quantityMax].map((n) => n && format(toMl(n * by, unit, measures)))
  return high && high !== low ? `${low.replace(/ \w+$/, '')}–${high}` : low
}
function showOf({ status, unit, size }, units) {
  if (status === 'poured') return units.drink === 'both' ? 'both' : units.drink === (isMetricPour(unit) ? 'ml' : 'oz') ? 'typed' : 'other'
  // "1 (14 oz) can" is still needed for shopping.
  return units.food === 'cups' ? 'typed' : units.food === 'grams' && !size ? 'other' : 'both'
}

export function printedLine(saved, { units = usualUnits, measures } = {}) {
  const { id, section, original, marks, status, unit, quantity, grams, gramsMax, size, also } = saved
  const line = { id, section, before: withFractions(original), grams: null, after: '' }
  const amounts = marks.filter((m) => m.part === 'unit' || m.part === 'quantity')
  const amount = amounts.filter((m) => m.part === 'unit').at(-1) ?? amounts.at(-1)
  if (!amount) return line
  // Keep "tsp." and "1 cup (8 oz)" in one piece.
  const aside = original.slice(amount.end).match(rest)
  const end = amount.end + aside[0].length
  // "1 cup (chopped) walnuts": those words stay when the cup goes.
  const words = aside[1] && !onlyAmount.test(aside[1]) ? aside[1] : ''
  const show = showOf(saved, units)
  const put = (text) => inUnits({ ...line, before: withFractions(original.slice(0, end)), grams: text, after: withFractions((show === 'other' ? words : '') + original.slice(end)) }, original.slice(0, amounts[0].start), show)
  // "1½ oz (45 ml)" already says both.
  if (status === 'poured') return also && isPourUnit(also.unit) && isMetricPour(also.unit) !== isMetricPour(unit) ? line : put(beside(saved, 1, measures))
  const inOunces = units.weight === 'oz'
  // "half a pound of butter"
  if (inOunces && ['ounce', 'pound'].some((one) => one === unit || one === also?.unit)) return line
  if (grams === null || ((inOunces ? typedOunces : typedGrams).test(original) && !(size && quantity > 1))) return line
  const givenInOunces = status === 'given' && aside[1] && ['ounce', 'pound'].includes(also?.unit)
  if (status !== 'weighed' && !givenInOunces && !(inOunces && status === 'given')) return line
  const weight = formatWeight(grams, gramsMax, units.weight)
  return weight ? put(weight) : line
}

/** The same for a scaled batch, with `flag` for what the cook has to decide. */
export function batchLine(line, batch, { units = usualUnits, measures } = {}) {
  if (batch === 1) return printedLine(line, { units, measures })
  const { before, grams, after, flag, lead } = scaleLine(line, batch, measures, units.weight)
  const scaled = { id: line.id, section: line.section, before: withFractions(before), grams, after: withFractions(after), flag: withFractions(flag) }
  if (lead === undefined) return scaled
  const shown = inUnits({ ...scaled, grams: grams ?? beside(line, batch, measures) }, lead, showOf(line, units))
  // Without the spoons, it does not matter how well they fit.
  return shown.alone ? { ...shown, flag: withFractions(flag.replace(spoonFlags, '')) } : shown
}

/** What a step says in a batch: { text }, and `flag` when an amount in it is not scaled. New amounts are bold. */
export function batchStep(text, recipe, ingredients, batch) {
  if (batch === 1) return { text }
  const { parts, left } = scaleStep(text, ingredients, batch, rulesOf(recipe))
  return {
    text: parts.map((part) => (part.text ? from + part.text + to : part)).join(''),
    ...(left.length > 0 && { flag: `${left.map((amount) => `“${amount}”`).join(' and ')} ${left.length > 1 ? 'are' : 'is'} as first written.` }),
  }
}

const batchNames = { 0.5: 'Half batch', 1.5: 'One and a half batches', 2: 'Double batch', 3: 'Triple batch' }
export const batchName = (batch) => batchNames[batch] ?? `${formatNumber(batch)} × the recipe`
export const batchNote = 'Bold amounts in the method are for this batch too. Pan size, times and amounts in the notes are as first written.'
/** What to do differently in the oven for a batch (see engine/baking.js), or null. */
export const batchBaking = (recipe, steps, ingredients, batch, measured) =>
  isDrink(recipe) ? null : bakingFor({ title: recipe.title, steps: inOrder(steps), ingredients: ingredients.filter((line) => !line.swap).map((line) => line.original) }, batch, measured)
/** "2 × 24 cookies". What a cook typed here is too free to do sums with. */
export const batchYield = (made, batch) => (batch === 1 || !made ? made : `${formatNumber(batch)} × ${made.replace(/^(?:About|Around|Approximately)\b/, (word) => word.toLowerCase())}`)

const describing = /^(?:(?:about|very|extra-large|large|medium-size|medium|small|tiny|ripe|fresh|freshly|whole|cold|warm|hot)\s+)+/i
const foodName = (ingredient) => ingredient.trim().replace(describing, '').toLowerCase()
const key = (name) => name.replace(/(?<=[a-z]{2}[^s\s])s$/, '')

function ingredientIndex(recipes, ingredients) {
  const order = new Map(recipes.map((r, i) => [r.id, i]))
  const entries = new Map()
  for (const { recipeId, ingredient, swap } of ingredients) {
    const name = foodName(ingredient)
    if (swap || !name || !order.has(recipeId)) continue
    if (!entries.has(key(name))) entries.set(key(name), { name, ids: new Set() })
    entries.get(key(name)).ids.add(recipeId)
  }
  return [...entries.values()]
    .sort((a, b) => byName(a.name, b.name))
    .map(({ name, ids }) => ({ name: name[0].toUpperCase() + name.slice(1), recipes: [...ids].sort((a, b) => order.get(a) - order.get(b)) }))
}

const cups = {
  us: 'A cup is the US cup of 237 mL, a tablespoon is 15 mL and a teaspoon is 5 mL.',
  metric: 'A cup is the metric cup of 250 mL, a tablespoon is 15 mL and a teaspoon is 5 mL.',
  australian: 'A cup is 250 mL, a tablespoon is the Australian one of 20 mL and a teaspoon is 5 mL.',
}
/** `recipes` need a title, measures and kind. */
export function measuring(recipes, units = usualUnits) {
  if (!recipes.length) return []
  const [food, drinks] = [recipes.filter((r) => !isDrink(r)), recipes.filter(isDrink)]
  const used = [...new Set(recipes.map((r) => r.measures))]
  const cupText = used.length === 1 ? [cups[used[0]]] : used.map((m) => `${cups[m]} Used in: ${recipes.filter((r) => r.measures === m).map((r) => r.title).join(', ')}.`)
  const inOunces = units.weight === 'oz'
  const [name, cupOfFlour] = inOunces ? ['ounces', '4.2 oz'] : ['grams', '120 g']
  const scaleOnly = inOunces ? ' These are ounces on a scale, not fluid ounces. Amounts under half an ounce have no weight.' : ''
  const together = (text) => text.replace(/(?<=\d) (?=mL|g\b|oz\b)/g, '\u00a0')
  const weights = {
    both: `The weight beside a cup or spoon measure is in ${name}. Use either one.${scaleOnly} A line without a weight is measured as written.`,
    grams: `Amounts are in ${name}.${scaleOnly} A line without a weight is measured as written.`,
  }[units.food]
  const weighed = food.length > 0 && Boolean(weights)
  const ounces = { both: 'The millilitres and ounces are the same amount. Use either one.', oz: 'Drinks are in fluid ounces.', ml: 'Drinks are in millilitres.' }[units.drink]
  return [
    weighed && { title: 'Weights', text: [weights] },
    { title: 'Cups and spoons', text: used.length === 1 ? [`${cupText[0]} All are level.`] : [...cupText, 'All are level.'] },
    drinks.length > 0 && { title: 'Drinks', text: [`${ounces} An ounce is 30 mL, as on a jigger.`] },
    weighed && food.some((r) => r.measures === 'us') && { title: 'Flour', text: [`A cup of all-purpose flour is ${cupOfFlour}: fluffed up, spooned into the cup and leveled off. Scooping straight from the bag packs in more.`] },
    weighed && { title: 'Liquids', text: [drinks.length ? `Except in drinks, liquids are given in ${name} too, so everything can go in one bowl on the scale.` : `Liquids are given in ${name} too, so everything can go in one bowl on the scale.`] },
    weighed && { title: 'Sources', text: ['Dry ingredients mostly follow the King Arthur Baking ingredient weight chart, and liquids USDA FoodData Central.'] },
  ].filter(Boolean).map((m) => ({ ...m, text: m.text.map(together) }))
}

/** Everything the template needs. `book` is the four lists of recipe.js. */
export function bookPages(book, options = {}) {
  const parsed = v.safeParse(Options, options)
  if (!parsed.success) throw new Error(`Book settings: ${parsed.issues.map((issue) => `${v.getDotPath(issue)}: ${issue.message}`).join('; ')}`)
  if (!book.recipes.length) throw new Error('There are no recipes to print.')
  const { notes: kinds, batch, ...settings } = parsed.output
  if (batch && book.recipes.length > 1) throw new Error('Only one recipe at a time can be printed as a batch.')
  const only = batch ? { recipes: [book.recipes[0].id], contents: [], measuring: [], index: [] } : settings.only
  delete settings.only

  const others = book.recipes.some((r) => r.category.trim()) ? 'Other recipes' : ''
  const chapterOf = (r) => r.category.trim() || others
  const names = [...new Set(book.recipes.map(chapterOf))]
  const rows = (list, id) => inOrder(list.filter((row) => row.recipeId === id))
  const inBook = new Map(book.recipes.map((r) => [r.id, r]))
  const linesOf = (r, inLine) => {
    const printed = (line) => inLine(batchLine(line, batch ?? 1, { units: settings.units, measures: r.measures }))
    const swapOf = ([first, ...more]) => {
      if (first.swap !== 'make') return { lines: [first, ...more].map((row) => (({ id, section, ...line }) => line)(printed(row))) }
      const to = inBook.get(first.to)
      return { make: first.original, ...(to && { to: to.id, ...(chapterOf(to) && { chapter: chapterOf(to) }) }) }
    }
    return withSwaps(rows(book.ingredients, r.id)).map(({ line, swaps }) => ({ ...printed(line), ...(swaps.length > 0 && { swaps: swaps.map(swapOf) }) }))
  }
  const turned = (r) => isRightToLeft([r.title, ...[...rows(book.ingredients, r.id), ...rows(book.steps, r.id)].map((row) => row.original ?? row.text)].join(' '))
  const chapters = [...names.filter((name) => name !== others), ...names.filter((name) => name === others)].map((name) => ({
    name,
    recipes: book.recipes
      .filter((r) => chapterOf(r) === name)
      .sort((a, b) => byName(a.title, b.title))
      .map((r) => {
        const ownNotes = book.notes.filter((n) => n.recipeId === r.id)
        const { measured, words, inLine, inStep } = wordsOf(r, [...rows(book.ingredients, r.id), ...rows(book.steps, r.id), ...ownNotes], settings.units)
        const bakingOf = () => {
          const baking = batchBaking(r, rows(book.steps, r.id), rows(book.ingredients, r.id), batch ?? 1, measured)
          return baking && { baking }
        }
        return {
          id: r.id,
          print: !only || only.recipes.includes(r.id),
          title: r.title,
          ...(turned(r) && { rtl: true }),
          intro: measured(r.intro),
          source: r.source,
          facts: [['Makes', batchYield(r.yield, batch ?? 1)], ['Prep', r.prepTime], ['Cook', r.cookTime]].filter(([, value]) => value).map(([name, value]) => [name, measured(value)]),
          ingredients: linesOf(r, inLine),
          ...bakingOf(),
          steps: rows(book.steps, r.id).map(({ id, section, text }) => ({ id, section, ...inStep(batchStep(text, r, rows(book.ingredients, r.id), batch ?? 1)) })),
          notes: ownNotes.filter((n) => kinds.includes(n.kind)).map(({ on, kind, text }) => ({ on, kind, text: words(text) })),
        }
      }),
  }))
  const lists = only ? only.contents.map(({ name, titles }) => ({ name, recipes: titles.map((title) => ({ id: null, title })) })) : chapters.map(({ name, recipes }) => ({ name, recipes: recipes.map(({ id, title }) => ({ id, title })) }))
  const openerOf = (name) => {
    if (!name || settings.sections === 'none') return null
    if (settings.sections === 'list') return lists.find((list) => list.name === name)?.recipes ?? null
    return !only || only.sections.includes(name) ? [] : null
  }
  // A binder can still have a chapter that no recipe is in now.
  const older = [...(only?.sections ?? []), ...lists.map((list) => list.name)].filter((name, i, all) => !names.includes(name) && all.indexOf(name) === i)
  const moved = settings.binding === 'binder' && settings.sections === 'list'
  const recipes = chapters.flatMap((c) => c.recipes).filter((r) => !only || only.index.includes(r.id))
  return {
    settings: { ...settings, whole: !only, batch: batch && batch !== 1 ? { name: batchName(batch), note: batchNote } : null },
    measuring: measuring(only ? only.measuring : book.recipes, settings.units),
    contents: moved ? lists.filter((list) => !list.name) : lists,
    chapters: [...older.map((name) => ({ name, recipes: [] })), ...chapters].map((c) => ({ ...c, opener: openerOf(c.name) })),
    titles: [...recipes].sort((a, b) => byName(a.title, b.title)).map((r) => r.id),
    index: ingredientIndex(recipes, book.ingredients),
  }
}
