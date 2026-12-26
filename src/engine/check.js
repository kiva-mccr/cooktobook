// Purpose: what the checker screen does to a line: change what a part is, weigh
// it again, suggest a match. Also remembers matches the user picked by hand.
//
// Rules and pitfalls:
// - A pick is remembered for the ingredient plus every word that changes what a
//   cup of it weighs: "chopped walnuts", "walnuts" and "rice, cooked" are three
//   different things. So are "rice" and "rice, cold", which was cooked.
// - Correcting a part must not hide a doubt it did not settle: "1 heaping cup"
//   stays doubtful whatever is corrected.
// - Salt is the exception: the same word can mean another grain size in the next
//   recipe. So a pick for salt counts in its own recipe only. It is never saved
//   with the picks, but read back from the recipe's lines by withSalts().
// - A brand is part of what a pick is remembered under, so "King Arthur flour" is
//   asked about once and "flour" never. `brands` holds which words the user said
//   are a brand (true) or are not (false).
// - The user's own weights are only ever used through a pick, so their names are
//   marked and never equal one in the table. They count as liquids, so "8 oz" of
//   them is asked about and never taken for a weight.
import { cutOut, parseLine, saidAs } from './parse-line.js'
import { afterIngredient, entryName, isCookedGrain, isRawGrain, plainEntry, saysFlakes, seaSalt, weigh, withoutBrand } from './weigh.js'
import table from './weights.json' with { type: 'json' }

export const partNames = ['quantity', 'unit', 'brand', 'ingredient', 'preparation']
export const noChoices = { picks: {}, own: [] }

// Reasons that picking a match can settle.
const unmatched = ['not in the table', 'which salt?', 'no figure for this kind', 'no figure for this preparation', 'new brand']
export const canMatch = (line) => unmatched.includes(line.reason) || line.match !== null

const amountDoubts = ['no amount', 'inexact measure', 'two amounts', 'two readings of the number', 'each or in total']

const said = (line, test) =>
  line.marks
    .filter(test)
    .map((m) => line.original.slice(m.start, m.end))
    .join(' ')
const amountOf = (line) => said(line, (m) => ['quantity', 'unit'].includes(m.part))

// What may follow an ingredient without changing what a cup of it weighs.
const harmless = /^(?:divided|optional|as needed|to taste|or to taste|softened|cold|warm|chilled|(?:at )?room temperature|(?:plus|or) (?:more|extra)\b.*|(?:for|preferably|such as)\b.*)$/i

/** What a pick is remembered under, such as "chopped black walnuts". */
export function pickKey(line) {
  const named = line.marks.filter((m) => m.part === 'ingredient')
  if (!named.length) return ''
  const amount = line.marks.filter((m) => ['quantity', 'unit'].includes(m.part) && m.end <= named[0].start).at(-1)
  const end = named.at(-1).end
  const name = line.original.slice(amount?.end ?? line.marks[0].start, end).replace(/^[\s.,]*(?:\([^)]*\)\s*)?(?:of\s+)?/i, '')
  const tail = afterIngredient(line).replace(/^[\s,;(]+|[\s(),.–—-]+$/g, '')
  return `${name}${tail && (isCookedGrain(line) || !harmless.test(tail)) ? `, ${tail}` : ''}`.toLowerCase().replace(/\s+/g, ' ')
}
const saltWord = /\b(?:salts?|sel)\b/i
const isSalt = (line) => saltWord.test(line.ingredient)
export function pickFor(line, { picks, salts = {} }) {
  const from = isSalt(line) ? salts : picks
  return Object.hasOwn(from, pickKey(line)) ? from[pickKey(line)] : undefined
}

// What these lines were matched to. Two different ones for the same words count as none.
function matchesOf(lines) {
  const found = {}
  for (const line of lines) {
    const key = pickKey(line)
    found[key] = Object.hasOwn(found, key) && found[key] !== line.match ? undefined : line.match
  }
  return found
}
/** Adds the salts picked in this recipe. */
export const withSalts = (choices, lines) => ({ ...choices, salts: matchesOf(lines.filter((l) => l.match && isSalt(l))) })
/**
 * Adds everything this recipe was matched to, for editing it. A recipe from a
 * friend was matched with picks that are not on this device.
 */
export const withMatches = (choices, lines) => ({ ...withSalts(choices, lines), picks: { ...matchesOf(lines.filter((l) => l.match && !isSalt(l))), ...choices.picks } })
/** What may be saved for all recipes. */
export const withoutSalts = ({ salts, ...choices }) => choices

/** Everything unsettled about a line, given which parts it now has. */
export function doubtsOf(line) {
  const brand = saidAs(line, 'brand')
  const inPlace = parseLine(line.original, { brand })
  const fresh = inPlace.brand === brand ? inPlace : parseLine(withoutBrand(line).original, { brand: '' })
  const oneSpace = (text) => text.replace(/\s+/g, ' ')
  const sameAmount = amountOf(line) === amountOf(fresh)
  const doubts = fresh.doubts.filter((doubt) => doubt === 'inexact measure' || (amountDoubts.includes(doubt) ? sameAmount : oneSpace(line.ingredient) === oneSpace(fresh.ingredient)))
  if (!sameAmount) {
    if (['quantity', 'unit'].some((part) => line.marks.filter((m) => m.part === part).length > 1) || line.marks.some((m) => ['quantity', 'unit'].includes(m.part) && line.original.slice(m.start, m.end).includes('('))) doubts.push('two amounts')
    const amount = parseAmount(line)
    doubts.push(...amount.doubts)
    // Something in the amount was not a number or a unit.
    if (saidAs(line, 'quantity') && (amount.ingredient !== 'x' || amount.preparation || amount.quantity === null)) doubts.push('two readings of the number')
  }
  if (!line.ingredient) doubts.push('no ingredient found')
  return doubts
}
// Whoever marks all of "1 200" as the number means 1200.
const wholeNumber = (text) => (/^\d{1,3}(?:\s\d{3})+$/.test(text) ? text.replace(/\s/g, '') : text)
const parseAmount = (line) => parseLine(`${wholeNumber(saidAs(line, 'quantity'))} ${saidAs(line, 'unit')} x`)

/** Weighs a saved or corrected line again. */
export const reweigh = (line, { measures, drink, choices = noChoices }) => ({
  ...line,
  ...weigh({ ...line, kind: 'ingredient', doubts: doubtsOf(line) }, { measures, drink, extra: choices.own, pick: pickFor(line, choices) }),
})

/** Says that the text from start to end is this part, or 'none'. */
export function setPart(line, start, end, part, options) {
  const { original } = line
  const trimmed = (m) => {
    const text = original.slice(m.start, m.end)
    return { ...m, start: m.start + text.length - text.trimStart().length, end: m.end - text.length + text.trimEnd().length }
  }
  const pieces = cutOut(original, line.marks, { start, end })
  if (part !== 'none') pieces.push({ part, start, end })
  const marks = []
  for (const m of pieces.map(trimmed).filter((m) => m.end > m.start).sort((a, b) => a.start - b.start)) {
    const last = marks.at(-1)
    if (last?.part === m.part && !original.slice(last.end, m.start).trim()) last.end = m.end
    else marks.push({ ...m })
  }
  const next = { ...line, marks }
  next.brand = saidAs(next, 'brand')
  next.ingredient = saidAs(next, 'ingredient')
  next.preparation = saidAs(next, 'preparation')
  if (amountOf(next) !== amountOf(line)) {
    const { quantity, quantityMax, unit } = parseAmount(next)
    Object.assign(next, { quantity, quantityMax, unit, size: null, also: null })
  }
  return reweigh(next, options)
}

/** The user wants this line without a weight. */
export const leaveOut = (line) => ({ ...line, status: 'skipped', reason: 'left as written', match: null, grams: null, gramsMax: null })

/** Remembers a match, and forgets own weights that no pick uses any more. */
export function pick(choices, line, name) {
  if (isSalt(line)) return { ...choices, salts: { ...choices.salts, [pickKey(line)]: name } }
  const picks = { ...choices.picks, [pickKey(line)]: name }
  return { ...choices, picks, own: choices.own.filter((e) => isOwnSalt(e) || Object.values(picks).includes(e.names[0])) }
}

/** Adds the user's own weight of a cup and picks it for this line. */
export function addOwn(choices, line, grams) {
  // Recipes can each have their own salt, so its name says which one it is.
  const name = `${pickKey(line)}${isSalt(line) ? ` ${grams}` : ''}${ownMark}`
  const entry = { names: [name], grams, amount: 1, unit: 'cup', liquid: true }
  return pick({ ...choices, own: [...choices.own.filter((e) => e.names[0] !== name), entry] }, line, name)
}
export const ownMark = ' (my own weight)'
const isOwnSalt = (entry) => saltWord.test(entry.names[0])

/** Remembers which words are a brand, from lines whose brand the user changed. */
export function learnBrands(choices, lines) {
  const brands = { ...choices.brands }
  for (const { original, brand } of lines) {
    const guess = parseLine(original, { known: brands }).brand
    if (guess === brand) continue
    if (guess) brands[guess] = false
    if (brand) brands[brand] = true
  }
  return { ...choices, brands }
}

/** Adds the picks made between `before` and `after` to the latest choices. */
export function addPicks(latest, before, after) {
  const picks = Object.entries(after.picks).filter(([key, name]) => before.picks[key] !== name)
  const own = after.own.filter((entry) => !before.own.includes(entry))
  const names = own.map((entry) => entry.names[0])
  const brands = Object.entries(after.brands ?? {}).filter(([name, is]) => before.brands?.[name] !== is)
  return { brands: { ...latest.brands, ...Object.fromEntries(brands) }, picks: { ...latest.picks, ...Object.fromEntries(picks) }, own: [...latest.own.filter((entry) => !names.includes(entry.names[0])), ...own] }
}

/** Takes back from the latest choices what was picked between `before` and `after`. Own weights may stay. */
export function dropPicks(latest, before, after) {
  const back = (list) => {
    const now = { ...latest[list] }
    for (const [key, value] of Object.entries(after[list] ?? {})) {
      if (before[list]?.[key] === value || now[key] !== value) continue
      if (before[list] && Object.hasOwn(before[list], key)) now[key] = before[list][key]
      else delete now[key]
    }
    return now
  }
  return { ...latest, picks: back('picks'), brands: back('brands') }
}

const words = (text) => (text.toLowerCase().match(/\p{L}{3,}/gu) ?? []).map((word) => word.replace(/(?<=[^s])s$/, ''))

/** Table entries whose name has the ingredient's main word, best first. */
export function suggest(line, { own }) {
  const plain = line.reason === 'new brand' && plainEntry(line, own)
  if (plain) return [plain, ...suggest({ ...withoutBrand(line), reason: '' }, { own }).filter((entry) => entry !== plain)]
  const main = words(line.ingredient).at(-1)
  const wanted = new Set(words(pickKey(line)))
  // Salts are offered in the order of the table, after any kind the line names.
  const salt = isSalt(line)
  // "cold rice" was cooked, so its raw weight is never offered.
  const cooked = isCookedGrain(line)
  return (salt ? [...table, ...own] : [...own, ...table])
    .filter((entry) => words(entryName(entry)).includes(main) && !(entryName(entry) === seaSalt && saysFlakes(line)) && !(cooked && isRawGrain(entry)))
    .map((entry) => {
      const have = words(entryName(entry))
      return { entry, score: have.filter((word) => wanted.has(word)).length - (salt ? 0 : have.length / 10) + (cooked && entry.prep?.includes('cooked') ? 9 : 0) }
    })
    .sort((a, b) => b.score - a.score)
    .map(({ entry }) => entry)
}

export function search(text, { own }) {
  const wanted = text.trim().toLowerCase()
  return [...own, ...table].filter((entry) => [entryName(entry), ...entry.names].some((name) => name.toLowerCase().includes(wanted)))
}
