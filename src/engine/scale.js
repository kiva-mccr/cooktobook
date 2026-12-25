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
// - A second amount on the line ("3 potatoes, about 1 lb") is either replaced
//   too or named in the flag. It must never pass as scaled.
// - Cups and spoons are compared in teaspoons. How many go in a cup differs per
//   country.
import pluralize from 'pluralize'
import { allUnits } from './parse-line.js'
import { formatGrams } from './weigh.js'

for (const [one, many] of [['chili', 'chilies'], ['cookie', 'cookies'], ['brownie', 'brownies']]) pluralize.addIrregularRule(one, many)

const teaspoons = {
  us: { cup: 48, tablespoon: 3, teaspoon: 1 },
  metric: { cup: 50, tablespoon: 3, teaspoon: 1 },
  australian: { cup: 50, tablespoon: 4, teaspoon: 1 },
}
const cupsIn = { pint: 2, quart: 4, gallon: 16 }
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
  const spoons = [...[1, 2, 3].map((n) => [n, 'tablespoon']), ...[1 / 8, 1 / 4, 1 / 2, 1, 1.25, 1.5, 2, 2.25, 2.5].map((n) => [n, 'teaspoon'])]
  const tools = [...[cups, cups + 1].flatMap((n) => [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4].map((part) => [n + part, 'cup'])).filter(([n]) => n), ...spoons]

  const one = closest(tools.map((tool) => [tool]))
  if (off(one) <= tolerance) return { text: say(one[0]), rough: false }
  // Of equally close pairs the first wins: ending in tablespoons, then the
  // biggest first measure.
  const pairs = spoons
    .flatMap((b) => tools.filter((a) => value(b) < value(a) && (a[1] !== b[1] || (a[1] === 'teaspoon' && a[0] < 1))).map((a) => [a, b]))
    .sort((x, y) => (y[1][1] === 'tablespoon') - (x[1][1] === 'tablespoon') || value(y[0]) - value(x[0]))
  const best = closest([one, ...pairs])
  return { text: best.map(say).join(' + '), rough: off(best) > tolerance }
}

// Reasons for having no weight that say nothing against the amount.
const sureAmount = ['not in the table', 'which salt?', 'no figure for this kind', 'no figure for this preparation', 'ounces or fluid ounces?', "which country's measure?", 'a choice of ingredients', 'more than one ingredient']
const vague = ['pinch', 'dash', 'drop', 'handful']
const containers = ['bag', 'bottle', 'box', 'can', 'carton', 'container', 'envelope', 'jar', 'pack', 'package', 'packet', 'tin']
const unscaled = 'Not scaled. This amount is as first written.'
const uneven = 'Does not divide evenly. Round up or down.'

const digits = '(?:\\d[\\d\\s/⁄.,–-]*|[¼-¾⅐-⅞]\\s*)'
const inWords = '(?:an?|one|two|three|four|five|six|seven|eight|nine|ten|twelve|half an?|half)[\\s-]+'
const measured = Object.values(allUnits)
  .filter((unit) => ['volume', 'mass'].includes(unit.type))
  .flatMap((unit) => [unit.short, unit.plural, ...unit.alternates])
  .concat('cup', 'tablespoon', 'teaspoon', 'ounce', 'pound', 'gram', 'pint', 'quart')
  .sort((a, b) => b.length - a.length)
  .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|')
// "1 lb", "a teaspoon", but not "6 oz each", which stays true.
const otherMeasure = new RegExp(`(?<![\\p{L}\\d])(?:${digits}|${inWords})(?:${measured})(?![\\p{L}])(?!\\.?\\s+each\\b)`, 'iu')
// "or 2 Yukon Gold", "about 7 bunches", "(about 80)", but not "about 2 inches".
const otherCount = new RegExp(`(?<=(?:^|[^\\p{L}])(?:or|plus|and|about|of) )(?:about )?(?:${digits}|${inWords})(?<=[\\s])(?!(?:to|x|×|inch|inches|in|cm|mm|minutes?|hours?|days?|degrees|percent|little|few|bit)\\b)\\p{L}+|(?<=about )\\d+(?=\\))`, 'iu')
// "Juice of a lemon", "Small bunch of thyme", "One egg": an amount without a number.
const amountInWords = /\bof (?:an?|one|two|three|four|half)\b|^(?:an?|one|two|three|four|five|six|half)\b/i

// "egg" and "eggs", when the number passes one.
function numbered(word, was, n) {
  if (was > 1 === n > 1 || /dozen$/i.test(word) || !/\p{L}$/u.test(word)) return word
  const last = word.match(/\p{L}+$/u)[0]
  return word.slice(0, -last.length) + (n > 1 ? pluralize.plural(last) : pluralize.singular(last))
}

/**
 * A saved ingredient row, `by` times: { before, grams, after, flag }. `flag`
 * says what the cook has to decide, or is empty.
 */
export function scaleLine(line, by, measures = 'us') {
  const { original, unit, size, also, status, reason } = line
  const asWritten = (flag = '') => ({ before: original, grams: null, after: '', flag })
  const amounts = line.marks.filter((m) => m.part === 'quantity' || m.part === 'unit')
  const [first] = amounts
  const last = amounts.at(-1)
  if (reason === 'heading') return asWritten()
  if (status === 'flagged' && !sureAmount.includes(reason)) return asWritten(unscaled)
  // "Pinch of salt"
  const bare = line.quantity === null && vague.includes(unit) && first?.start === 0
  const quantity = bare ? 1 : line.quantity
  if (quantity === null) return asWritten(unit || /[\d¼-¾⅐-⅞]/.test(original) || amountInWords.test(original) ? unscaled : '')
  if (!(quantity > 0) || !first) return asWritten(unscaled)

  const n = quantity * by
  const max = line.quantityMax === null ? null : line.quantityMax * by
  const typed = original.slice(first.start, last.end)
  const both = (format) => (max === null ? format(n) : `${format(n)} to ${format(max)}`)
  const type = allUnits[unit]?.type
  let flag = ''
  let text
  let after = original.slice(last.end)

  if (vague.includes(unit) && n < 1) {
    text = `${formatNumber(by)} × ${typed}`
    flag = 'Too small to measure.'
  } else if (!size && (type === 'volume' || type === 'mass') && !vague.includes(unit)) {
    if (['cup', 'tablespoon', 'teaspoon'].includes(unit) || (measures === 'us' && cupsIn[unit] && !isWhole(n * 2))) {
      const found = [n, max].filter((m) => m !== null).map((m) => measure(m * (cupsIn[unit] ?? 1), cupsIn[unit] ? 'cup' : unit, measures))
      if (found.includes(null)) {
        text = `${formatNumber(by)} × ${typed}`
        flag = 'Too small for a measuring spoon.'
      } else {
        text = found.map((f) => f.text).join(' to ')
        if (found.some((f) => f.rough)) flag = 'Nearest spoon measure, not exact.'
      }
    } else if (unit === 'gram') text = both(formatGrams)
    else if (unit === 'pound' && /\./.test(both(formatNumber))) text = `${both((m) => formatNumber(m * 16))} oz`
    else text = `${both(formatNumber)} ${amounts.length === 2 ? numbered(original.slice(last.start, last.end), line.quantityMax ?? quantity, max ?? n) : (allUnits[unit].short || unit)}`
    // "1 packed cup" becomes "½ cup packed".
    const between = amounts.length === 2 && !flag.startsWith('Too') ? original.slice(first.end, last.start).replace(/^[\s-]+|[\s-]+$/g, '') : ''
    if (between) text += ` ${between}`
    after = after.replace(/^\.(?!\d)/, '')
  } else {
    if (amounts.filter((m) => m.part === 'quantity').length > (bare ? 0 : 1)) return asWritten(unscaled)
    const [was, now] = [line.quantityMax ?? quantity, max ?? n]
    const container = containers.includes(unit)
    const cuts = container || /\beggs?\b/i.test(line.ingredient) ? 1 : unit === 'stick' ? 4 : 2
    if (![n, max ?? n].every((m) => isWhole(m * cuts))) flag = uneven
    const word = amounts.find((m) => m.part === 'unit')
    if (bare) text = `${formatNumber(n)} ${numbered(typed.toLowerCase(), 1, n)}`
    else {
      const count = amounts.find((m) => m.part === 'quantity')
      const named = line.marks.find((m) => m.part === 'ingredient' && m.start >= count.end)
      const noun = word && word.start >= count.end ? word : !unit && named && !/\bor\b/i.test(line.ingredient) ? named : null
      text = both(formatNumber)
      if (noun) text += original.slice(count.end, noun.start) + numbered(original.slice(noun.start, noun.end), was, now)
      after = original.slice(noun?.end ?? count.end)
    }
  }

  // The writer's own second measure goes, because it is for the old amount.
  if (also) {
    const without = after.replace(/^\s*\/\s*[\d.,/⁄\s¼-¾⅐-⅞]+\p{L}+\.?|^([^(]*?)\s*\([^)]*\d[^)]*\)/u, '$1')
    if (without === after) return asWritten(unscaled)
    after = without
  }
  // "honey (1 c)": the weight goes after the bracket.
  const closing = after.match(/^\s*\)/)?.[0] ?? ''
  const before = original.slice(0, first.start) + text + closing
  after = after.slice(closing.length)
  const left = `${original.slice(0, first.start)}\n${after}`
  const other = left.match(otherMeasure) ?? left.match(otherCount)
  if (other) flag = [flag, `“${other[0].trim()}” is as first written.`].filter(Boolean).join(' ')

  let grams = null
  const known = line.grams !== null && unit !== 'gram' && unit !== 'kilogram' && !(size && near(n, 1) && ['gram', 'kilogram'].includes(size.unit))
  if (known) {
    const [low, high] = [line.grams * by, line.gramsMax === null ? null : line.gramsMax * by].map((g) => g && formatGrams(g))
    grams = high && high !== low ? `${low.replace(' g', '')}–${high}` : low
  }
  return { before, grams, after, flag }
}
