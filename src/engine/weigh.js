// Purpose: turns a read ingredient line into grams, or says why not.
//
// The figures are in weights.json, one ingredient per line. King Arthur's chart
// is used for dry ingredients and USDA FoodData Central for liquids; the other
// one fills gaps. `fdcId` links to the food at
// https://fdc.nal.usda.gov/food-details/<fdcId>/nutrients, for nutrition later.
//
// Rules and pitfalls:
// - Never guess. No exact name match, a doubt, or an unknown preparation means
//   no weight. A missing weight is harmless; a wrong one ruins a recipe.
// - "1 cup chopped pecans" is measured chopped, "1 cup pecans, chopped" is
//   measured whole. So only words before the ingredient pick the figure.
// - King Arthur's chart is copyrighted: add single figures with credit, never
//   copy it wholesale.
// - Do not round here. formatGrams() rounds for printing only.
import { convertUnit, unitsOfMeasure } from 'parse-ingredient'
import table from './weights.json' with { type: 'json' }

// Millilitres where they differ from the US measures.
const measureSystems = {
  us: {},
  metric: { cup: 250, tablespoon: 15, teaspoon: 5 },
  australian: { cup: 250, tablespoon: 20, teaspoon: 5 },
}
export const measureNames = Object.keys(measureSystems)

const kindOf = (unit) => unitsOfMeasure[unit]?.type
const millilitres = (quantity, unit, measures = 'us') =>
  measureSystems[measures][unit] ? quantity * measureSystems[measures][unit] : convertUnit(quantity, unit, 'milliliter')
const inGrams = (quantity, unit) => convertUnit(quantity, unit, 'gram')

const plain = (text) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[’‘`]/g, "'")
    .replace(/[-\s]+/g, ' ')
    .replace(/[.,*]+$/, '')
    .trim()
    .replace(/(?<=\w{3}[^s\s])s\b/g, '')

// Words that do not change what a cup weighs.
const extras = /\b(?:fresh squeezed|fresh|good quality|best quality|high quality|low sodium|reduced sodium|no salt added|cold|warm|hot|boiling|lukewarm|tepid|organic|soft|very|unbleached|bleached|ripe|large|medium|small|raw)\b/g
const neutral = new Set('finely coarsely roughly thinly thickly very freshly well firmly tightly gently diagonally cooled not too and or but peeled seeded pitted cored trimmed squeezed beaten drained rinsed cleaned washed dried shelled shucked defrosted thawed hulled stemmed chilled skinned husked unpeeled unsifted softened toasted'.split(' '))

function preparations(text) {
  const words = text.toLowerCase().replace(/(?:loosely|lightly) packed/g, 'loose').match(/[\p{L}-]+/gu) ?? []
  return words.filter((word) => !neutral.has(word))
}

/** The name a table entry goes by, such as "pecans, chopped". */
export const entryName = (entry) => (entry.prep && !entry.prep.includes('') ? `${entry.names[0]}, ${entry.prep[0]}` : entry.names[0])

function findEntry(parsed, entries) {
  const full = plain(parsed.ingredient)
  const short = full.replace(extras, ' ').replace(/\s+/g, ' ').trim()
  const named = [full, short].map((name) => entries.filter((e) => e.names.some((n) => plain(n) === name))).find((list) => list.length)
  if (!named) return { reason: /\bsalt$/.test(short) ? 'which salt?' : 'not in the table' }

  const at = parsed.marks.find((m) => m.part === 'ingredient')?.start ?? 0
  const said = (test) => preparations(parsed.marks.filter((m) => m.part === 'preparation' && test(m)).map((m) => parsed.original.slice(m.start, m.end)).join(' '))
  const before = said((m) => m.start < at)
  const takes = (entry, prep) => (entry.prep ?? ['']).includes(prep)
  if (before.length > 1) return { reason: 'no figure for this preparation' }
  let entry = named.find((e) => takes(e, before[0] ?? ''))
  // "1 cup cheddar, grated" can only have been measured grated.
  if (!entry && !before.length) entry = named.find((e) => !e.onlyBefore && said((m) => m.start > at).some((prep) => takes(e, prep)))
  return entry ? { entry } : { reason: 'no figure for this preparation' }
}

// An ounce of these may well be a fluid ounce.
const pours = /\b(?:water|milk|cream|juice|broth|stock|wine|beer|ale|stout|cider|vinegar|oil|sauce|syrup|liqueur|rum|gin|vodka|whiske?y|bourbon|scotch|rye|tequila|mezcal|brandy|cognac|vermouth|sherry|port|soda|tonic|coffee|tea|espresso|champagne|prosecco|soup|extract|bitters|buttermilk|half and half|kirsch|campari|aperol)\b(?! (?:cheese|chocolate|sausage))/

/**
 * Weighs one line read by parseLine().
 * @param {object} options
 * @param {'us'|'metric'|'australian'} [options.measures] which cup and spoon
 * @param {object[]} [options.extra] the user's own entries, tried first
 * @param {string} [options.pick] entryName() the user chose by hand
 * @returns {{status: 'weighed'|'given'|'skipped'|'flagged', reason: string, match: string|null, grams: number|null, gramsMax: number|null}}
 */
export function weigh(parsed, { measures = 'us', extra = [], pick } = {}) {
  const result = (status, reason, grams = null, entry = null) => ({
    status,
    reason,
    match: entry && entryName(entry),
    grams: grams && grams(parsed.quantity),
    gramsMax: grams && parsed.quantityMax !== null ? grams(parsed.quantityMax) : null,
  })
  const { quantity, unit, size, also } = parsed
  if (parsed.kind === 'section') return result('skipped', 'heading')
  if (parsed.doubts.length) return result('flagged', parsed.doubts[0])
  if (['pinch', 'dash', 'drop', 'handful'].includes(unit)) return result('skipped', 'too vague to weigh')
  if (quantity === null) return result('skipped', 'no amount')

  const entries = [...extra, ...table]
  const chosen = pick && entries.find((e) => entryName(e) === pick)
  const { entry, reason } = chosen ? { entry: chosen } : findEntry(parsed, entries)

  // The writer already gave the weight: "1 cup (120 g) flour".
  if (kindOf(also?.unit) === 'mass' && !(also.unit === 'ounce' && isPoured())) {
    if (parsed.quantityMax !== null) return result('flagged', 'two amounts')
    return result('given', '', () => inGrams(also.quantity, also.unit), entry)
  }

  // A weight, or packages of a known size.
  const measured = size && unit ? { each: size.quantity, unit: size.unit } : { each: 1, unit }
  if (kindOf(measured.unit) === 'mass') {
    if (measured.unit === 'ounce' && isPoured()) return result('flagged', 'ounces or fluid ounces?')
    const metric = !size && ['gram', 'kilogram', 'milligram'].includes(unit)
    return result(metric ? 'given' : 'weighed', '', (n) => inGrams(n * measured.each, measured.unit), entry)
  }

  if (unit === 'stick') {
    if (!['butter', 'margarine'].includes(entry?.names[0])) return result('flagged', 'not in the table')
    return result('weighed', '', (n) => (n * gramsPerMl(entry) * millilitres(1, 'cup')) / 2, entry)
  }
  if (kindOf(measured.unit) !== 'volume') return result('skipped', 'counted')
  if (!entry) return result('flagged', reason)
  return result('weighed', '', (n) => gramsPerMl(entry) * millilitres(n * measured.each, measured.unit, measures), entry)

  function isPoured() {
    return entry ? Boolean(entry.liquid) : pours.test(plain(parsed.ingredient))
  }
}

// The sources measure with US cups and spoons.
const gramsPerMl = (entry) => entry.grams / millilitres(entry.amount, entry.unit)

/** Grams as printed: whole, or one decimal under 10 g. */
export function formatGrams(grams) {
  const exact = grams + 1e-6 // 0.75 × 198 comes out as 148.49999…
  return `${exact < 9.95 ? Math.max(0.1, Math.round(exact * 10) / 10) : Math.round(exact)} g`
}
