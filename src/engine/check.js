// Purpose: what the checker screen does to a line: change what a part is, weigh
// it again, suggest a match. Also remembers matches the user picked by hand.
//
// Rules and pitfalls:
// - A pick is remembered for the ingredient plus the words before it, because
//   "chopped walnuts" and "walnuts" weigh differently by the cup.
// - Correcting a part must not hide a doubt it did not settle: "1 heaping cup"
//   stays doubtful whatever the ingredient is.
// - The user's own weights count as liquids, so "8 oz" of them is asked about
//   and never taken for a weight.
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

/** What a pick is remembered under, such as "chopped black walnuts". */
export function pickKey(line) {
  const at = line.marks.find((m) => m.part === 'ingredient')?.start ?? 0
  return `${said(line, (m) => m.part === 'preparation' && m.start < at)} ${line.ingredient}`.trim().toLowerCase().replace(/\s+/g, ' ')
}
export const pickFor = (line, { picks }) => (Object.hasOwn(picks, pickKey(line)) ? picks[pickKey(line)] : undefined)

/** Weighs a saved or corrected line again. */
export function reweigh(line, { measures, choices = noChoices }) {
  const fresh = parseLine(line.original)
  const doubts = fresh.doubts.filter((doubt) => (amountDoubts.includes(doubt) ? amountOf(line) === amountOf(fresh) : line.ingredient === fresh.ingredient))
  if (amountOf(line) !== amountOf(fresh) && ['quantity', 'unit'].some((part) => line.marks.filter((m) => m.part === part).length > 1)) doubts.push('two amounts')
  if (!line.ingredient) doubts.push('no ingredient found')
  return { ...line, ...weigh({ ...line, kind: 'ingredient', doubts }, { measures, extra: choices.own, pick: pickFor(line, choices) }) }
}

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
    const { quantity, quantityMax, unit } = parseLine(`${saidAs(next, 'quantity')} ${saidAs(next, 'unit')} x`)
    Object.assign(next, { quantity, quantityMax, unit, size: null, also: null })
  }
  return reweigh(next, options)
}

/** The user wants this line without a weight. */
export const leaveOut = (line) => ({ ...line, status: 'skipped', reason: 'left as written', match: null, grams: null, gramsMax: null })

export const pick = (choices, line, name) => ({ ...choices, picks: { ...choices.picks, [pickKey(line)]: name } })

/** Adds the user's own weight of a cup and picks it for this line. */
export function addOwn(choices, line, grams) {
  const name = pickKey(line)
  const entry = { names: [name], grams, amount: 1, unit: 'cup', liquid: true }
  return pick({ ...choices, own: [...choices.own.filter((e) => e.names[0] !== name), entry] }, line, name)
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
