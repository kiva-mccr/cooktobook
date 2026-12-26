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
// - `short` holds names that mean the entry only by the spoon and with nothing
//   said about them: "1 tsp oregano" is dried, "oregano, chopped" is not.
// - `alone` entries stand for several foods, so any remark after the name, such
//   as "chopped nuts (I use almonds)", means no weight.
// - A brand can be another food on the scale: "Better Than Bouillon chicken stock"
//   is a paste. So a brand that is not in the table is never weighed as the plain
//   food by itself; the user is asked, and check.js remembers the answer.
// - King Arthur's chart is copyrighted: add single figures with credit, never
//   copy it wholesale.
// - Do not round here. formatGrams() rounds for printing only.
import { isPourUnit } from './pour.js'
import { allUnits, convert, saidAs, vague, withoutEmoji } from './parse-line.js'
import table from './weights.json' with { type: 'json' }

// Millilitres where they differ from the US measures.
const measureSystems = {
  us: {},
  metric: { cup: 250, tablespoon: 15, dessertspoon: 10, teaspoon: 5 },
  australian: { cup: 250, tablespoon: 20, dessertspoon: 10, teaspoon: 5 },
}
// Not the same amount in every country.
const national = ['gill', 'half pint', 'pint', 'quart', 'half gallon', 'gallon', 'fluid ounce']
export const measureNames = Object.keys(measureSystems)

const kindOf = (unit) => allUnits[unit]?.type
export const millilitres = (quantity, unit, measures = 'us') =>
  measureSystems[measures][unit] ? quantity * measureSystems[measures][unit] : convert(quantity, unit, 'milliliter')
const inGrams = (quantity, unit) => convert(quantity, unit, 'gram')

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

// The names of a table entry, ready to compare. Kept, because every line is
// compared with the whole table.
const namesKept = new WeakMap()
function namesOf(entry) {
  if (!namesKept.has(entry)) namesKept.set(entry, entry.names.map(plain))
  return namesKept.get(entry)
}

// Words that do not change what a cup weighs.
const extras = /\b(?:fresh squeezed|fresh|good quality|best quality|high quality|low sodium|reduced sodium|no salt added|cold|warm|hot|cool|barely|boiling|lukewarm|tepid|organic|soft|very|unbleached|bleached|ripe|large|medium|small|raw)\b/g
const neutral = new Set('cold warm hot cool boiling lukewarm tepid finely coarsely roughly thinly thickly very freshly well firmly tightly gently diagonally cooled not too and or but peeled seeded pitted cored trimmed squeezed beaten drained rinsed cleaned washed dried shelled shucked defrosted thawed hulled stemmed chilled skinned husked unpeeled unsifted softened toasted'.split(' '))

const harmless =
  /^(?:(?:about|approximately|as|at|for|in|if|or|plus|preferably|room|see|such|to|with|and|optional|divided|separated|more|cut|your|any|homemade|store-bought|warm|cold|hot|chilled|melted|chopped|sliced|slivered|diced|cubed|minced|grated|shredded|flaked|crumbled|mashed|ground|sifted|packed|broken|torn|crushed|cooked|cooled|lightly|loosely|not|halved|quartered)\b|(?:finely|coarsely|roughly|thinly|very|well|freshly)\s)|^(?:peeled|seeded|pitted|cored|trimmed|beaten|drained|rinsed|washed|thawed|hulled|softened|toasted|scalded|unsifted|firmly packed)\b|\d/i

// Nothing after the name that says more about the food.
const nothingSaid = /^[\s,;.()–—-]*(?:(?:divided|optional|(?:or )?to taste|(?:or|plus) more|as needed|if (?:needed|desired)|for (?:the )?\p{L}+)(?!\p{L})[\s,;.()–—-]*)*$/iu
// The same name, but another food on the scale: "peaches, dried and chopped".
const otherForm = /\b(?<!(?:pat|patted|spun|and|well) )(?:dried|dry)\b|\b(?:candied|crystalli[sz]ed|canned|jarred|pickled|fried|powder(?:ed)?|strips|ribbons)\b/i

function preparations(text) {
  const words = text
    .toLowerCase()
    .replace(/(?:loosely|lightly|not(?: too)?(?: (?:tightly|firmly|well))?) packed/g, 'loose')
    // "not cooked" is not "cooked". "Not too finely chopped" is still chopped.
    .replace(/(?<!\p{L})not (?!too )(?:\p{L}+ly )?(?=\p{L})/gu, 'not-')
    .match(/[\p{L}-]+/gu) ?? []
  return [...new Set(words)].filter((word) => !neutral.has(word))
}

// Nobody measures raw rice cold or hot, so then it was cooked: "4 cups cold rice".
const grain = /\b(?:rice|barley|millet|quinoa|couscous|bulgur|lentils|chickpeas|beans)$/
const temperature = /\b(?:hot|warm|cold|cooled|chilled|leftover|steamed)\b(?!\s+(?:tap |running )?water)/i

/** Whether a line is about a grain that was already cooked. */
export const isCookedGrain = ({ ingredient, original }) => grain.test(ingredient.toLowerCase()) && (temperature.test(original) || /(?<!\bnot )\bcooked\b/i.test(original))
/** Whether a table entry is a raw grain. */
export const isRawGrain = (entry) => grain.test(entry.names[0]) && !entry.prep?.includes('cooked')

/** What follows the ingredient, up to an amount at the end: "tahini (1 c)". */
export function afterIngredient({ original, marks }) {
  const end = marks.findLast((m) => m.part === 'ingredient')?.end ?? original.length
  const amount = marks.find((m) => m.start >= end && ['quantity', 'unit'].includes(m.part))
  return withoutEmoji(amount ? original.slice(end, amount.start).replace(/[\s,(–—-]*(?:about|approximately|around)?\s*$/i, '') : original.slice(end))
}

/** The name a table entry goes by, such as "pecans, chopped". */
export const entryName = (entry) => (entry.prep && !entry.prep.includes('') ? `${entry.names[0]}, ${entry.prep[0]}` : entry.names[0])

// "butter (like Kerrygold)" is any butter.
const example = /[(,;]?\s*(?:preferably|ideally|such as|like|i use|we use|e\.g\.,?)\s*$/i

/** The line as if no brand was written. Spaces take its place, so marks still fit. */
export function withoutBrand(line) {
  const brands = line.marks.filter((m) => m.part === 'brand')
  if (!brands.length) return line
  let { original } = line
  for (const m of brands) {
    let { start, end } = m
    start -= original.slice(0, start).match(example)?.[0].length ?? 0
    const [open, close] = [original.slice(0, start).match(/\(\s*$/), original.slice(end).match(/^\s*\)/)]
    if (/^\s*\(/.test(original.slice(start)) && close) end += close[0].length
    else if (open && close) [start, end] = [open.index, end + close[0].length]
    original = original.slice(0, start) + ' '.repeat(end - start) + original.slice(end)
  }
  const marks = line.marks.filter((m) => m.part !== 'brand' && original.slice(m.start, m.end).trim())
  return { ...line, original, brand: '', marks }
}
/** What a brand would weigh as when it is taken for the plain food. */
export const plainEntry = (line, own = []) => findEntry(withoutBrand(line), [...own, ...table]).entry

// Flakes weigh less than grains of the same salt, and a brand may be either.
export const seaSalt = 'granulated sea salt'
export const saysFlakes = ({ original }) => /\b(?:flak\w*|fleur|smoked|maldon)\b/i.test(original.replace(/\bplus (?:more|extra)\b.*/i, ''))
const isOtherSalt = (entry, parsed) => entry?.names[0] === seaSalt && (saysFlakes(parsed) || parsed.marks.some((m) => m.part === 'brand'))

function findEntry(parsed, entries) {
  const brand = parsed.marks.find((m) => m.part === 'brand')
  if (brand) {
    // Some brands have their own figure, such as Diamond Crystal salt.
    const first = brand.start < parsed.marks.find((m) => m.part === 'ingredient')?.start
    const marks = parsed.marks.flatMap((m) => (m !== brand ? [m] : first ? [{ ...m, part: 'ingredient' }] : []))
    const whole = findEntry({ ...parsed, marks, ingredient: saidAs({ ...parsed, marks }, 'ingredient') }, entries)
    if (whole.entry?.names.some((name) => plain(name).includes(plain(saidAs(parsed, 'brand'))))) return whole
    const unbranded = findEntry(withoutBrand(parsed), entries)
    if (!unbranded.entry || example.test(parsed.original.slice(0, brand.start))) return unbranded
    return { reason: 'new brand' }
  }
  const full = plain(parsed.ingredient)
  const short = full.replace(extras, ' ').replace(/\s+/g, ' ').trim()
  const named = [full, short].map((name) => entries.filter((e) => namesOf(e).includes(name))).find((list) => list.length)
  // "sugar, powdered" is powdered sugar.
  const first = parsed.marks.findIndex((m) => m.part === 'ingredient')
  const tail = afterIngredient(parsed).match(/^\s*(?:[,(;]|[–—-]\s)\s*([^,;()]+)/)?.[1].trim() ?? ''
  const turned = tail && plain(`${tail} ${parsed.ingredient}`)
  const inverted = turned && entries.find((e) => namesOf(e).includes(turned))
  const start = parsed.marks[first]?.start ?? 0
  const amount = parsed.marks.filter((m) => ['quantity', 'unit'].includes(m.part) && m.end <= start).at(-1)
  const before = withoutEmoji(parsed.original.slice(amount?.end ?? 0, start))
  const after = afterIngredient(parsed)
  const plainly = nothingSaid.test(after)
  const said = (test) => preparations(parsed.marks.filter((m) => m.part === 'preparation' && test(m)).map((m) => parsed.original.slice(m.start, m.end)).join(' '))
  const prepBefore = said((m) => m.start < start)
  const prepAfter = said((m) => m.start > start)
  const cooked = (entry) => grain.test(entry.names[0]) && temperature.test(`${before} ${parsed.ingredient} ${after}`)
  if (inverted && !(inverted.prep && !inverted.prep.includes(''))) {
    // "cooked rice, basmati" is not raw basmati rice.
    if ([...prepBefore, ...prepAfter].includes('cooked') || cooked(inverted)) return { reason: 'no figure for this preparation' }
    return { entry: inverted }
  }
  const brief = plainly && /^[\s.•*·▢☐-]*(?:of\s+)?$/i.test(before) && ['teaspoon', 'tablespoon'].includes(parsed.unit) && entries.find((e) => e.short?.includes(full))
  if (brief) return { entry: brief }
  if (!named) return { reason: /\bsalt$/.test(short) ? 'which salt?' : 'not in the table' }

  // "fresh currants" are not the dried ones the table means.
  if (/^fresh\b/.test(full) && named[0].names.some((n) => n.startsWith('dried '))) return { reason: 'not in the table' }
  if (otherForm.test(after)) return { reason: 'no figure for this kind' }
  // One or two unknown words after the name may make it another food: "mustard, dry".
  if (/^\S+(?:\s\S+)?$/.test(tail) && !harmless.test(tail)) return { reason: 'no figure for this kind' }

  if (/\bnot packed\b/i.test(tail) || prepAfter.some((prep) => ['cooked', 'loose'].includes(prep))) return { reason: 'no figure for this preparation' }
  const takes = (entry, prep) => (entry.prep ?? ['']).includes(prep)
  if (prepAfter.includes('packed') && !named.some((e) => takes(e, 'packed'))) return { reason: 'no figure for this preparation' }
  if (prepBefore.length > 1) return { reason: 'no figure for this preparation' }
  let entry = named.find((e) => takes(e, prepBefore[0] ?? ''))
  // "1 cup cheddar, grated" can only have been measured grated.
  if (!entry && !prepBefore.length) entry = named.find((e) => !e.onlyBefore && prepAfter.some((prep) => takes(e, prep)))
  if (entry?.alone && !plainly) return { reason: 'no figure for this kind' }
  if (entry && !entry.prep?.includes('cooked') && cooked(entry)) return { reason: 'no figure for this preparation' }
  return entry ? { entry } : { reason: 'no figure for this preparation' }
}

// An ounce of these may well be a fluid ounce.
const pours = /\b(?:water|milk|cream|juice|broth|stock|wine|beer|ale|stout|cider|vinegar|oil|sauce|syrup|liqueur|rum|gin|vodka|whiske?y|bourbon|scotch|rye|tequila|mezcal|brandy|cognac|vermouth|sherry|port|soda|tonic|coffee|tea|espresso|champagne|prosecco|soup|extract|bitters|buttermilk|half and half|kirsch|campari|aperol|kefir|cola|coke|lemonade|limeade|seltzer|eggnog|nectar|schnapps|absinthe|amaretto|cointreau|triple sec|grand marnier|curacao|kahlua|chartreuse|calvados|armagnac|marsala|madeira|sake|mirin|liquor|spirits?|concentrate)\b(?! (?:cheese|chocolate|sausage))/

// What is eaten or muddled, not poured. Judged by its last word: "ginger" is
// solid, "ginger beer" and "cream of coconut" are not. plain() has taken an s off.
const lastWord = (text) => plain(text).split(' of ')[0].split(' ').at(-1)
const solids = new Set([
  ...table.filter((e) => !e.liquid).flatMap((e) => e.names.map(lastWord)).filter((word) => !pours.test(word) && !/^(?:puree|pulp|honey|agave|grenadine|cordial|bitter|tonic|squash|barley|saffron)$/.test(word)),
  ...'fruit berry berrie strawberry strawberrie blackberry blackberrie raspberry raspberrie blueberry blueberrie cranberry cranberrie cherry cherrie currant grape melon watermelon cantaloupe honeydew pineapple peach peache mango mangoe papaya kiwi plum pear apple apricot fig date lychee guava passionfruit pomegranate rhubarb cucumber celery carrot beet tomato tomatoe jalapeno chile chili chilie pepper ginger lemongrass mint basil rosemary thyme sage cilantro lavender leaf leave sprig petal flower zest peel rind wheel wedge slice chunk piece cube bean seed nut pod stick powder sugar salt chocolate cocoa candy cookie marshmallow bacon butter'.split(' '),
])
const isSolid = (ingredient) => solids.has(lastWord(ingredient))

// The weight of "butter or margarine", if they are within 2% of each other.
function sameEither(parsed, options) {
  const [name, ...more] = parsed.marks.filter((m) => m.part === 'ingredient')
  const or = name && [...parsed.original.slice(name.start, name.end).matchAll(/\s+or\s+/gi)]
  if (more.length || or?.length !== 1) return null
  const [end, start] = [name.start + or[0].index, name.start + or[0].index + or[0][0].length]
  const only = (from, to) => {
    // Spaces take the place of the other one, so marks still fit.
    const original = parsed.original.slice(0, name.start) + ' '.repeat(from - name.start) + parsed.original.slice(from, to) + ' '.repeat(name.end - to) + parsed.original.slice(name.end)
    return weigh({ ...parsed, original, ingredient: original.slice(from, to), marks: parsed.marks.map((m) => (m === name ? { ...m, start: from, end: to } : m)), doubts: [] }, options)
  }
  const [a, b] = [only(name.start, end), only(start, name.end)]
  return [a, b].every((w) => w.status === 'weighed') && Math.abs(a.grams - b.grams) <= a.grams * 0.02 ? a : null
}

/**
 * Weighs one line read by parseLine().
 * @param {object} options
 * @param {'us'|'metric'|'australian'} [options.measures] which cup and spoon
 * @param {boolean} [options.drink] an ounce is a fluid ounce, and nothing poured is weighed
 * @param {object[]} [options.extra] the user's own entries, tried first
 * @param {string} [options.pick] entryName() the user chose by hand
 * @returns {{status: 'weighed'|'given'|'poured'|'skipped'|'flagged', reason: string, match: string|null, grams: number|null, gramsMax: number|null}}
 */
export function weigh(parsed, { measures = 'us', drink = false, extra = [], pick } = {}) {
  const result = (status, reason, grams = null, entry = null) => ({
    status,
    reason,
    match: entry && entryName(entry),
    grams: grams && grams(parsed.quantity),
    gramsMax: grams && parsed.quantityMax !== null ? grams(parsed.quantityMax) : null,
  })
  const { quantity, unit, size, also } = parsed
  const entries = [...extra, ...table]
  const chosen = pick && entries.find((e) => entryName(e) === pick)
  const found = chosen ? { entry: chosen } : parsed.kind === 'section' ? {} : findEntry(parsed, entries)
  const { entry, reason } = !chosen && isOtherSalt(found.entry, parsed) ? { reason: 'which salt?' } : found
  if (parsed.kind === 'section') return result('skipped', 'heading')
  // Which of two juices it is does not matter for the millilitres.
  const settled = drink && isPourUnit(unit) && isPoured() ? parsed.doubts.filter((doubt) => !['a choice of ingredients', 'more than one ingredient'].includes(doubt)) : parsed.doubts
  // A choice does not matter either when both weigh the same: "butter or margarine".
  const eitherOr = settled.length === 1 && settled[0] === 'a choice of ingredients'
  const either = eitherOr && !chosen && sameEither(parsed, { measures, drink, extra })
  if (either) return either
  const unsure = eitherOr && chosen ? [] : settled
  if (unsure.length) return result('flagged', unsure[0])
  if (vague.includes(unit)) return result('skipped', 'too vague to weigh')
  if (quantity === null) return result('skipped', 'no amount')

  if (drink) {
    if (['tablespoon', 'dessertspoon', 'teaspoon'].includes(unit)) return result('skipped', 'spoon')
    if (size) return result('skipped', 'counted')
    // "4 oz strawberries" is a weight, also in a drink.
    const food = entry ?? plainEntry(parsed, extra)
    if (isPourUnit(unit) && !(food ? !food.liquid : isSolid(parsed.ingredient)) && !(kindOf(also?.unit) === 'mass' && also.unit !== 'ounce')) {
      return measures !== 'us' && national.includes(unit) ? result('flagged', 'which country\'s measure?') : result('poured', '')
    }
  }

  // Spoons and cups were added up in US sizes, and a pint is not the same everywhere.
  const foreign = measures !== 'us'
  if (foreign && parsed.marks.filter((m) => m.part === 'unit').length > 1 && kindOf(unit) === 'volume') return result('flagged', 'two amounts')

  const isMetric = (name) => ['gram', 'kilogram', 'milligram'].includes(name)
  // The writer already gave the weight: "1 cup (120 g) flour".
  if (kindOf(also?.unit) === 'mass' && !isMetric(unit) && !(also.unit === 'ounce' && isPoured())) {
    if (parsed.quantityMax !== null) return result('flagged', 'two amounts')
    return result('given', '', () => inGrams(also.quantity, also.unit), entry)
  }

  // A weight, or packages of a known size.
  const measured = size && unit ? { each: size.quantity, unit: size.unit } : { each: 1, unit }
  if (kindOf(measured.unit) === 'mass') {
    if (measured.unit === 'ounce' && isPoured()) return result('flagged', 'ounces or fluid ounces?')
    const metric = !size && isMetric(unit)
    return result(metric ? 'given' : 'weighed', '', (n) => inGrams(n * measured.each, measured.unit), entry)
  }

  if (unit === 'stick') {
    if (!['butter', 'margarine'].includes(entry?.names[0])) return result('flagged', reason === 'new brand' ? reason : 'not in the table')
    return result('weighed', '', (n) => (n * gramsPerMl(entry) * millilitres(1, 'cup')) / 2, entry)
  }
  if (kindOf(measured.unit) !== 'volume') return result('skipped', 'counted')
  if (!entry) return result('flagged', reason)
  if (foreign && national.includes(measured.unit)) {
    if (!['milliliter', 'liter'].includes(also?.unit)) return result('flagged', 'which country\'s measure?')
    return result('weighed', '', () => gramsPerMl(entry) * millilitres(also.quantity, also.unit), entry)
  }
  return result('weighed', '', (n) => gramsPerMl(entry) * millilitres(n * measured.each, measured.unit, measures), entry)

  function isPoured() {
    return entry ? Boolean(entry.liquid) : pours.test(plain(parsed.ingredient))
  }
}

// The sources measure with US cups and spoons.
const gramsPerMl = (entry) => entry.grams / millilitres(entry.amount, entry.unit)

const gramsPerOz = 28.349523
/** Ounces as printed: "4.2 oz", "1 lb 1.2 oz", and whole ounces from two pounds on. */
export function formatOunces(grams) {
  const exact = grams / gramsPerOz + 1e-6
  const oz = exact < 31.95 ? Math.round(exact * 10) / 10 : Math.round(exact)
  const [pounds, left] = [Math.floor(oz / 16), Math.round((oz % 16) * 10) / 10]
  return [pounds && `${pounds} lb`, (left || !pounds) && `${left} oz`].filter(Boolean).join(' ')
}

/**
 * What to print beside an amount. In ounces it is null under half an ounce, where a
 * spoon is more exact. `max` is for a range, or null.
 */
export function formatWeight(grams, max, weight = 'g') {
  if (weight === 'oz' && (max ?? grams) < gramsPerOz / 2) return null
  const [low, high] = [grams, max].map((g) => g && (weight === 'oz' ? formatOunces(g) : formatGrams(g)))
  if (!high || high === low) return low
  return `${/lb/.test(low + high) ? `${low} ` : low.replace(/ \w+$/, '')}–${/lb/.test(low + high) ? ' ' : ''}${high}`
}

/** Grams as printed: whole, or one decimal under 10 g. */
export function formatGrams(grams) {
  const exact = grams + 1e-6 // 0.75 × 198 comes out as 148.49999…
  return `${exact < 9.95 ? Math.max(0.1, Math.round(exact * 10) / 10) : Math.round(exact)} g`
}
