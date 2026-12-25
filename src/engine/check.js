// Purpose: what the checker screen does to a line: change what a part is, weigh
// it again, suggest a match. Also remembers matches the user picked by hand.
//
// Rules and pitfalls:
// - A pick is remembered for the ingredient plus every word that changes what a
//   cup of it weighs: "chopped walnuts", "walnuts" and "rice, cooked" are three
//   different things.
// - Correcting a part must not hide a doubt it did not settle: "1 heaping cup"
//   stays doubtful whatever is corrected.
// - The user's own weights are only ever used through a pick, so their names are
//   marked and never equal one in the table. They count as liquids, so "8 oz" of
//   them is asked about and never taken for a weight.
import { parseLine } from './parse-line.js'
import { entryName, weigh } from './weigh.js'
import table from './weights.json' with { type: 'json' }

export const partNames = ['quantity', 'unit', 'ingredient', 'preparation']
export const noChoices = { picks: {}, own: [] }

// Reasons that picking a match can settle.
const unmatched = ['not in the table', 'which salt?', 'no figure for this kind', 'no figure for this preparation']
export const canMatch = (line) => unmatched.includes(line.reason) || line.match !== null

const amountDoubts = ['inexact measure', 'two amounts', 'two readings of the number', 'each or in total']

const said = (line, test) =>
  line.marks
    .filter(test)
    .map((m) => line.original.slice(m.start, m.end))
    .join(' ')
const saidAs = (line, part) => said(line, (m) => m.part === part)
const amountOf = (line) => said(line, (m) => ['quantity', 'unit'].includes(m.part))

// Words after the ingredient that change what a cup of it weighs.
const denser = /\b(?:cooked|packed|loose|loosely|lightly|drained|dry|dried|canned|frozen|powdered|sifted)\b/i

/** What a pick is remembered under, such as "chopped black walnuts". */
export function pickKey(line) {
  const named = line.marks.filter((m) => m.part === 'ingredient')
  const [at, end] = [named[0]?.start ?? 0, named.at(-1)?.end ?? line.original.length]
  const name = `${said(line, (m) => m.part === 'preparation' && m.start < at)} ${line.ingredient}`
  const tail = line.original.slice(end).replace(/^[\s,;(]+|[\s).]+$/g, '')
  const tidy = (text) => text.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!tail) return tidy(name)
  const outcome = (l) => {
    const { reason, match } = weigh({ ...l, kind: 'ingredient', doubts: [] })
    return reason + match
  }
  const bare = { ...line, original: line.original.slice(0, end), marks: line.marks.filter((m) => m.end <= end) }
  return tidy(denser.test(tail) || outcome(line) !== outcome(bare) ? `${name}, ${tail}` : name)
}
export const pickFor = (line, { picks }) => (Object.hasOwn(picks, pickKey(line)) ? picks[pickKey(line)] : undefined)

// Everything unsettled about a line, given which parts it now has.
function doubtsOf(line) {
  const fresh = parseLine(line.original)
  const sameAmount = amountOf(line) === amountOf(fresh)
  const doubts = fresh.doubts.filter((doubt) => doubt === 'inexact measure' || (amountDoubts.includes(doubt) ? sameAmount : line.ingredient === fresh.ingredient))
  if (!sameAmount) {
    if (['quantity', 'unit'].some((part) => line.marks.filter((m) => m.part === part).length > 1)) doubts.push('two amounts')
    const amount = parseAmount(line)
    doubts.push(...amount.doubts)
    // Something in the amount was not a number or a unit.
    if (saidAs(line, 'quantity') && (amount.ingredient !== 'x' || amount.preparation || amount.quantity === null)) doubts.push('two readings of the number')
  }
  if (!line.ingredient) doubts.push('no ingredient found')
  return doubts
}
const parseAmount = (line) => parseLine(`${saidAs(line, 'quantity')} ${saidAs(line, 'unit')} x`)

/** Weighs a saved or corrected line again. */
export const reweigh = (line, { measures, choices = noChoices }) => ({
  ...line,
  ...weigh({ ...line, kind: 'ingredient', doubts: doubtsOf(line) }, { measures, extra: choices.own, pick: pickFor(line, choices) }),
})

/** Says that the text from start to end is this part, or 'none'. */
export function setPart(line, start, end, part, options) {
  const { original } = line
  const trimmed = (m) => {
    const text = original.slice(m.start, m.end)
    return { ...m, start: m.start + text.length - text.trimStart().length, end: m.end - text.length + text.trimEnd().length }
  }
  const pieces = line.marks.flatMap((m) => (m.end <= start || m.start >= end ? [m] : [{ ...m, end: Math.max(m.start, start) }, { ...m, start: Math.min(m.end, end) }]))
  if (part !== 'none') pieces.push({ part, start, end })
  const marks = []
  for (const m of pieces.map(trimmed).filter((m) => m.end > m.start).sort((a, b) => a.start - b.start)) {
    const last = marks.at(-1)
    if (last?.part === m.part && !original.slice(last.end, m.start).trim()) last.end = m.end
    else marks.push({ ...m })
  }
  const next = { ...line, marks }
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
export function pick({ picks, own }, line, name) {
  const next = { ...picks, [pickKey(line)]: name }
  return { picks: next, own: own.filter((e) => Object.values(next).includes(e.names[0])) }
}

/** Adds the user's own weight of a cup and picks it for this line. */
export function addOwn(choices, line, grams) {
  const name = `${pickKey(line)}${ownMark}`
  const entry = { names: [name], grams, amount: 1, unit: 'cup', liquid: true }
  return pick({ ...choices, own: [...choices.own.filter((e) => e.names[0] !== name), entry] }, line, name)
}
export const ownMark = ' (my own weight)'

/** Adds the picks made between `before` and `after` to the latest choices. */
export function addPicks(latest, before, after) {
  const picks = Object.entries(after.picks).filter(([key, name]) => before.picks[key] !== name)
  const own = after.own.filter((entry) => !before.own.includes(entry))
  const names = own.map((entry) => entry.names[0])
  return { picks: { ...latest.picks, ...Object.fromEntries(picks) }, own: [...latest.own.filter((entry) => !names.includes(entry.names[0])), ...own] }
}

const words = (text) => (text.toLowerCase().match(/\p{L}{3,}/gu) ?? []).map((word) => word.replace(/(?<=[^s])s$/, ''))

/** Table entries whose name has the ingredient's main word, best first. */
export function suggest(line, { own }) {
  const main = words(line.ingredient).at(-1)
  const wanted = new Set(words(pickKey(line)))
  return [...own, ...table]
    .filter((entry) => words(entryName(entry)).includes(main))
    .map((entry) => {
      const have = words(entryName(entry))
      return { entry, score: have.filter((word) => wanted.has(word)).length - have.length / 10 }
    })
    .sort((a, b) => b.score - a.score)
    .map(({ entry }) => entry)
}

export function search(text, { own }) {
  const wanted = text.trim().toLowerCase()
  return [...own, ...table].filter((entry) => [entryName(entry), ...entry.names].some((name) => name.toLowerCase().includes(wanted)))
}
