// Purpose: works out an ingredient line for a bigger or smaller batch, in
// amounts that cups and spoons can measure. The saved recipe never changes.
//
// Our own, because the libraries tried (recipe-scale-conv, ingredient-math)
// print half of ⅓ cup as "0.17 cup" and flag nothing.
//
// Rules and pitfalls:
// - Never guess. A line that was not read with certainty prints as written and
//   says it is not scaled.
// - Only the amount is replaced. It may come after the ingredient: "honey (1 c)".
// - Weights are scaled and never rounded to fit a spoon.
// - Any other number left on the line ("3 potatoes, about 1 lb") is named in the
//   flag, unless it is a known harmless one, such as "1-inch pieces". A second
//   amount must never pass as scaled. The same goes for amounts in words.
// - `reason` holds only the first doubt about a line, and "No weight" wipes it.
//   So the doubts are worked out again here.
// - Cups and spoons are compared in teaspoons. How many go in a cup differs per
//   country.
import pluralize from 'pluralize'
import { doubtsOf } from './check.js'
import { allUnits, vague } from './parse-line.js'
import { formatOz, toMl } from './pour.js'
import { formatGrams, formatWeight } from './weigh.js'

for (const [one, many] of [['chili', 'chilies'], ['cookie', 'cookies'], ['brownie', 'brownies']]) pluralize.addIrregularRule(one, many)

const teaspoons = {
  us: { cup: 48, tablespoon: 3, teaspoon: 1 },
  metric: { cup: 50, tablespoon: 3, teaspoon: 1 },
  australian: { cup: 50, tablespoon: 4, teaspoon: 1 },
}
const cupsIn = { gill: 1 / 2, 'half pint': 1, pint: 2, quart: 4, 'half gallon': 8, gallon: 16 }
const tolerance = 0.05
const near = (a, b) => Math.abs(a - b) < 0.005
const isWhole = (n) => near(n, Math.round(n))

const signs = [[1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'], [2 / 3, '⅔'], [3 / 4, '¾']]
/** 1.5 becomes "1½", and 1.2 stays "1.2". */
export function formatNumber(n) {
  if (isWhole(n) && n >= 0.995) return String(Math.round(n))
  const whole = Math.floor(n)
  const sign = signs.find(([part]) => near(part, n - whole))?.[1]
  return sign ? `${whole || ''}${sign}` : String(Number(n.toPrecision(n < 1 ? 2 : 3)))
}

const names = { cup: (n) => (n > 1 ? 'cups' : 'cup'), tablespoon: () => 'tbsp', teaspoon: () => 'tsp' }
const say = ([n, unit]) => `${formatNumber(n)} ${names[unit](n)}`

/**
 * The measuring tools for an amount: { text: "2 tbsp + 2 tsp", rough }. `rough`
 * means no tools come within 5%. Null when it is less than the smallest spoon.
 */
export function measure(quantity, unit, measures = 'us') {
  const size = teaspoons[measures]
  const want = quantity * size[unit]
  if (want < (1 - tolerance) / 8) return null
  const value = ([n, of]) => n * size[of]
  const off = (list) => Math.abs(list.reduce((sum, one) => sum + value(one), 0) - want) / want
  const closest = (options) => options.reduce((best, next) => (off(next) < off(best) - 1e-9 ? next : best))

  const cups = Math.floor(want / size.cup)
  const spoons = [...[1, 2, 3].map((n) => [n, 'tablespoon']), ...[1 / 8, 1 / 4, 1 / 2, 1, 1.25, 1.5, 2, 2.25, 2.5, 3].map((n) => [n, 'teaspoon'])]
  const tools = [...[cups, cups + 1].flatMap((n) => [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4].map((part) => [n + part, 'cup'])).filter(([n]) => n), ...spoons]

  const one = closest(tools.map((tool) => [tool]))
  if (off(one) <= tolerance) return { text: say(one[0]), rough: false }
  // Of equally close pairs the first wins: ending in tablespoons, then the
  // biggest first measure.
  const pairs = spoons
    .flatMap((b) => tools.filter((a) => value(b) < value(a) && (a[1] !== b[1] || (a[1] === 'teaspoon' && isWhole(a[0] * 2) && b[0] < 1))).map((a) => [a, b]))
    .sort((x, y) => (y[1][1] === 'tablespoon') - (x[1][1] === 'tablespoon') || value(y[0]) - value(x[0]))
  const best = closest([one, ...pairs])
  return { text: best.map(say).join(' + '), rough: off(best) > tolerance }
}

// Doubts that say nothing against the amount.
const sureAmount = ['a choice of ingredients', 'more than one ingredient']
const containers = ['bag', 'bottle', 'box', 'can', 'carton', 'container', 'envelope', 'jar', 'pack', 'package', 'packet', 'pouch', 'sachet', 'sleeve', 'tin', 'tub', 'tube']
const unscaled = 'Not scaled. This amount is as first written.'
const [tooSmall, notExact] = ['Too small for a measuring spoon.', 'Nearest spoon measure, not exact.']
/** Finds the remarks that are only about spoons. */
export const spoonFlags = new RegExp(`^(?:${tooSmall}|${notExact}) ?`)
const uneven = 'Does not divide evenly. Round up or down.'

const digits = String.raw`(?:\d[\d./⁄,]*(?:\s+\d+[/⁄]\d+|\s?[¼-¾⅐-⅞])?|[¼-¾⅐-⅞])`
const numbers = `${digits}(?:\\s*(?:x|×|by|to|or|-|–)\\s*${digits})*`
const numberWord = '(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|twenty|thirty|half|quarter|thirds?|dozen|couple|several)\\b'
const measureWord = '(?:cups?|tablespoons?|teaspoons?|tbsps?|tsps?|pints?|quarts?|gallons?|ounces?|oz|pounds?|lbs?|grams?|kilos?|lit(?:er|re)s?)\\b'
const length = '(?:inch(?:es)?\\b|in\\.|cm\\b|mm\\b|["”″])'
// Numbers that stay true in any batch.
export const harmless = new RegExp(
  [
    `${numbers}[\\s-]*${length}(?:\\s*(?:x|×|by)\\s*${numbers}[\\s-]*${length}?)*`,
    '\\b(?:one|two|three|four|half)[\\s-]inch\\b',
    `${numbers}[\\s-]*(?:%|percent\\b|°|degrees?\\b|minutes?\\b|mins?\\b|hours?\\b|days?\\b|years?\\b)`,
    `${numbers}\\s*[\\p{L}.]+\\s+(?:each|apiece)\\b`,
    '\\beach\\b[^,;)]*',
    `\\bcut (?:in|into)\\s+(?:${numbers}|${numberWord})`,
    '\\bin one piece\\b',
    // Names with a number or a measure in them.
    '\\bpound cakes?\\b|half[\\s-](?:and|&)[\\s-]half|\\bfive[\\s-]spice\\b|\\b7[\\s-]?up\\b|\\b00\\b|\\b\\d\\d/\\d\\d\\b|\\b1[\\s-]to[\\s-]1\\b',
  ].join('|'),
  'giu',
)
const leftover = new RegExp(`(?<![\\p{L}\\d])(?:${numbers}|${numberWord}|an?\\s+(?=${measureWord}|pinch|dash|handful))(?:\\s*[^\\s,;()]+){0,2}`, 'giu')
// "Juice of a lemon", "Small bunch of thyme", "Quarter cup sugar": an amount
// without a number.
const amountInWords = new RegExp(`\\bof an?\\b|^(?:an?|large|medium|small|big|heaping|heaped|scant|level|rounded)\\b|\\b(?:${numberWord}|${measureWord})`, 'iu')

// "egg" and "eggs", when the number passes one.
function numbered(word, was, n) {
  if (was > 1 === n > 1 || /dozen$/i.test(word) || !/\p{L}$/u.test(word)) return word
  const last = word.match(/\p{L}+$/u)[0]
  return word.slice(0, -last.length) + (n > 1 ? pluralize.plural(last) : pluralize.singular(last))
}
// Abbreviations such as "oz" stay as they are.
const numberedUnit = (word, unit, was, n) => (/^(?:lbs?|#)$/i.test(word) ? (n > 1 ? 'lbs' : 'lb') : [unit, allUnits[unit].plural].includes(word.toLowerCase().replace('-', ' ')) ? numbered(word, was, n) : word)
// "1 cube bouillon" becomes "2 cubes bouillon".
const portion = /^(?:racks?|cubes?|scoops?|pieces?|squares?|knobs?|balls?|blocks?|wedges?|links?|bulbs?|pods?|rings?|batch(?:es)?|leaf|leaves|mugs?|glass(?:es)?|parts?|recipes?|rolls?|shots?|slabs?|sleeves?|thumbs?|tubs?|tubes?)\b|^[^,(]+?(?=\s+of\b)/i
function numberedFood(food, was, n) {
  if (/^of\b/i.test(food)) return food
  const part = food.match(portion)?.[0] ?? food
  return numbered(part, was, n) + food.slice(part.length)
}

/**
 * A saved ingredient row, `by` times: { before, grams, after, flag, lead }.
 * `flag` says what the cook has to decide, or is empty. `lead` is what `before`
 * has in front of the amount, and is missing when nothing was scaled.
 */
export function scaleLine(line, by, measures = 'us', weight = 'g') {
  const { original, unit, size, also } = line
  const type = allUnits[unit]?.type
  const asWritten = (flag = '') => ({ before: original, grams: null, after: '', flag })
  const amounts = line.marks.filter((m) => m.part === 'quantity' || m.part === 'unit')
  const [first] = amounts
  const last = amounts.at(-1)
  if (line.reason === 'heading') return asWritten()
  // "Pinch of salt"
  const bare = line.quantity === null && vague.includes(unit) && first?.start === 0
  const quantity = bare ? 1 : line.quantity
  if (quantity === null) return asWritten(unit || /[\d¼-¾⅐-⅞]/.test(original) || amountInWords.test(original.trim()) ? unscaled : '')
  if (!(quantity > 0) || !first || type === 'length' || doubtsOf(line).some((doubt) => !sureAmount.includes(doubt))) return asWritten(unscaled)
  const count = amounts.find((m) => m.part === 'quantity')
  if (!count && !bare) return asWritten(unscaled)
  // A correction by hand can mark a unit that was not understood, or leave a number out.
  if (unit === null && amounts.some((m) => m.part === 'unit')) return asWritten(unscaled)
  if (first.part === 'quantity' && amounts[1]?.part === 'unit' && /\d/.test(original.slice(first.end, amounts[1].start)) && !size) return asWritten(unscaled)
  // In "1 ripe Dole banana" the last part is what there is more of.
  const nouns = line.marks.filter((m) => m.part === 'ingredient' && m.start >= (count?.end ?? 0))
  const split = line.marks.some((m) => m.part === 'brand' && m.start > nouns[0]?.start && m.end <= nouns.at(-1).start)
  const noun = unit === null && nouns.at(split ? -1 : 0)
  // "1 and a half cups flour", "2 (to 3) cups": the amount was not understood.
  const upToNoun = noun ? original.slice(count.end, noun.end).replace(harmless, '') : ''
  if (!size && new RegExp(`\\d|\\b(?:${numberWord}|${measureWord})`, 'iu').test(upToNoun)) return asWritten(unscaled)

  const n = quantity * by
  const max = line.quantityMax === null ? null : line.quantityMax * by
  const [was, now] = [line.quantityMax ?? quantity, max ?? n]
  const typed = original.slice(first.start, last.end)
  const both = (format) => (max === null ? format(n) : `${format(n)} to ${format(max)}`)
  let flag = ''
  let text
  let after = original.slice(last.end)

  if (vague.includes(unit) && n < 1) {
    text = `${formatNumber(by)} × ${typed}`
    flag = 'Too small to measure.'
  } else if (!size && (type === 'volume' || type === 'mass') && !vague.includes(unit)) {
    after = after.replace(/^\.(?!\d)/, '')
    // "1 packed cup" becomes "½ cup packed".
    const between = amounts.length === 2 ? original.slice(first.end, last.start).replace(/^[\s-]+|[\s-]+$/g, '') : ''
    const holder = type === 'mass' && after.match(new RegExp(`^\\s*(?:${containers.join('|')}|pkg)\\b`, 'i'))?.[0]
    if (holder) {
      // "12 oz can milk" is two such cans, not one of 24 oz.
      text = `${formatNumber(by)} × ${typed}${holder}`
      after = after.slice(holder.length)
      if (!isWhole(by)) flag = uneven
    } else if (['cup', 'tablespoon', 'teaspoon'].includes(unit) || (measures === 'us' && cupsIn[unit] && !isWhole(n * 2))) {
      const found = [n, max].filter((m) => m !== null).map((m) => measure(m * (cupsIn[unit] ?? 1), cupsIn[unit] ? 'cup' : unit, measures))
      if (found.includes(null)) {
        text = `${formatNumber(by)} × ${typed}`
        flag = tooSmall
      } else {
        text = [found.map((f) => f.text).join(' to '), between].filter(Boolean).join(' ')
        if (found.some((f) => f.rough)) flag = notExact
      }
    } else {
      if (line.status === 'poured' && /ounce/.test(unit)) text = both((m) => formatOz(toMl(m, unit)))
      else if (unit === 'gram') text = both(formatGrams)
      else if (unit === 'pound' && /\./.test(both(formatNumber))) text = `${both((m) => formatNumber(m * 16))} oz`
      else text = `${both(formatNumber)} ${amounts.length === 2 ? numberedUnit(original.slice(last.start, last.end), unit, was, now) : allUnits[unit].short || unit}`
      if (between) text += ` ${between}`
    }
  } else {
    if (amounts.filter((m) => m.part === 'quantity').length > (bare ? 0 : 1)) return asWritten(unscaled)
    const cuts = containers.includes(unit) || /\beggs?\b/i.test(line.ingredient) ? 1 : unit === 'stick' ? 4 : 2
    if (![n, now].every((m) => isWhole(m * cuts))) flag = uneven
    const word = amounts.find((m) => m.part === 'unit')
    if (bare) text = `${formatNumber(n)} ${numbered(typed.toLowerCase(), 1, n)}`
    else {
      text = both(formatNumber)
      after = original.slice(count.end)
      if (word && word.start >= count.end) {
        text += (original.slice(count.end, word.start) || ' ') + numberedUnit(original.slice(word.start, word.end), unit, was, now)
        after = original.slice(word.end)
      } else if (noun && !/\bor\b/i.test(line.ingredient)) {
        text += (original.slice(count.end, noun.start) || ' ') + numberedFood(original.slice(noun.start, noun.end), was, now)
        after = original.slice(noun.end)
      }
    }
  }
  if (/^\p{L}/u.test(after)) after = ` ${after}`

  // The writer's own second measure goes, because it is for the old amount.
  if (also) {
    const without = after.replace(/^\s*\/\s*[\d.,/⁄\s¼-¾⅐-⅞]+(?:fl\.?\s?)?\p{L}+\.?|^([^(]*?)\s*\([^)]*\d[^)]*\)/u, '$1')
    if (without === after) return asWritten(unscaled)
    after = without
  }
  // "honey (1 c)": the weight goes after the bracket.
  const closing = after.match(/^\s*\)/)?.[0] ?? ''
  const before = original.slice(0, first.start) + text + closing
  after = after.slice(closing.length)
  // The size of one can, "1 can (14 oz)", stays true.
  const others = size ? after.replace(/^\s*\([^)]*\)/, '') : after
  // The 8 in "V-8" is a name.
  const unbranded = `${original.slice(0, first.start)} ; ${others}`.replace(line.brand || '', ' ')
  const other = [...unbranded.replace(harmless, ' ; ').matchAll(leftover)].map(([found]) => `“${found.trim()}”`)
  if (other.length) flag = [flag, `${other.join(' and ')} ${other.length > 1 ? 'are' : 'is'} as first written.`].filter(Boolean).join(' ')

  let grams = null
  const said = weight === 'oz' ? ['ounce', 'pound'] : ['gram', 'kilogram', 'milligram']
  const alreadySaid = said.includes(unit) || (size && near(n, 1) && said.includes(size.unit))
  if (line.grams !== null && !alreadySaid) grams = formatWeight(line.grams * by, line.gramsMax && line.gramsMax * by, weight)
  return { before, grams, after, flag, lead: original.slice(0, first.start) }
}
