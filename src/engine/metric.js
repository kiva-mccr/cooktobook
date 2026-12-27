// Purpose: finds temperatures and sizes in a recipe's words, writes "350" and
// "350 degrees" as "350°F", and works out °C and centimeters for who wants them.
//
// Our own, because the closest library (@jlucaspains/sharp-recipe-parser) reads
// "350°F" but not "350" or "350 degrees", and no pan sizes.
//
// Rules and pitfalls:
// - This is only for showing and printing. The saved words never change.
// - Never guess: what can mean two things stays as typed. "3- 9 inch pans" can be
//   three pans, and "10 1/4-inch slices" ten slices.
// - A range or a pair is only converted whole. When a part of it is unclear
//   ("8- or 9-inch", "two to three inches"), all of it stays as typed.
// - A space can be written many times. Never put `\s*` beside another one in a
//   pattern here: a long run of spaces would then freeze the page. Use `gap`.
// - "170°" has no letter, so it goes by the rest of the recipe (scaleOf).
// - Only ovens are rounded, to `oven` degrees, so that the time to cook stays
//   right. Bread centers, meat, milk, syrup and oil get the exact whole degree.
// - What was worked out is between two signs that no keyboard has, `from` and
//   `to`. Screens and book.typ make it bold, and must never show the signs.
// - A change to what "as written" prints makes binder sheets count as changed.
const oven = 5
export const [from, to] = ['\ue000', '\ue001']

const gap = '[\\s]{0,2}'
const parts = { '½': 1 / 2, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 1 / 4, '¾': 3 / 4, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8 }
const sign = `[${Object.keys(parts).join('')}]`
const inWords = { 'half an': 1 / 2, 'a half': 1 / 2, half: 1 / 2, 'a quarter': 1 / 4, quarter: 1 / 4, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 }
const number = `(?:\\d+[ -]\\d/\\d(?!\\d)|\\d/\\d(?!\\d)|\\d+ ?${sign}|${sign}|\\d+(?:\\.\\d+)?)`
function valueOf(text) {
  const [, whole, a, b] = text.match(/^(?:(\d+)[ -])?(\d)\/(\d)$/) ?? []
  if (b) return Number(whole ?? 0) + a / b
  const part = parts[text.at(-1)]
  return part ? Number(text.slice(0, -1)) + part : Number(text)
}
const round = (n, step) => Math.round(n / step) * step

// ---- Temperatures

const degree = `(?:${gap}(?:[°º˚]|·(?=\\s)|['’](?=${gap}[FC](?!\\p{L}))|-?(?:degrees?(?!\\p{L})|degs?(?!\\p{L})\\.?)))`
const letter = `(?:${gap}(f[ahrenit]{5,10}|cel[cs]ius|centigrade|[FC℉℃])(?!\\p{L}))`
const temperature = new RegExp(`(?<![\\p{L}\\d.,⁄$£€#]|\\d/)(\\d{2,3})(${degree})?${letter}?(?![\\p{L}\\d℉℃]|(?<=\\d)[/⁄]|[.,]\\d|${gap}%)`, 'giu')
const cooking = /\b(?:oven|bake[ds]?|baking|preheat(?:ed)?|broil|roast(?:ed|ing)?|air fryer|heat|cook|grill|smoker|temp(?:erature)?)\b/i
const notHeat = /^(?:\s?-?\s?(?:mins?|minutes?|hours?|hrs?|secs?|seconds?|g|gr|grams?|ml|oz|ounces?|lbs?|pounds?|cal|calories|watts?|w|x|by|inch(?:es)?|in\.|cm|mm|people|servings?|pieces?|cookies|muffins)\b|\s?[×"”]|\s[A-Z]|\s?-\s?\d{4})/
const leadsTo = /(?:\b(?:at|to|on|preheated|moderate|hot|oven|temp(?:erature)?|is|was)(?: (?:about|around|approximately|of))?|@|:)\s?$/i
const thenTime = /^(?: for|,)? (?:about )?\d+[^.]{0,12}\b(?:min|h(?:ou)?r)/i
const ofOven = /(?<!\bdutch )\boven|\b(?:bak(?:e[ds]?|ing)|preheat|broil|roast|air fryer|grill|smoker|cook)/gi
const ofFood = /\b(?:intern|interior|inside|center|centre|thermometer|registers?|reads?|syrup|candy|caramel|oil|water|milk|dough|meat|until|should be)\b/gi
const last = (words, text) => [...text.matchAll(words)].at(-1)?.index ?? -1
const ovenNext = /^\s?oven\b/i
// "rotate the pan 180°", "at a 45° angle", but not "turn the oven to 180°"
const turns = /\b(?:turn|rotat|angle|twist|swivel|spin|flip|swirl|tilt|bias|diagonal|clockwise|slic|knife|cut)/i
// "by 25 degrees", "rises 10 to 15 degrees", "runs 25 degrees hot"
const changes = /\b(?:by|add|subtract|plus|minus|within|another|extra|ris(?:es?|ing)|drops?|falls?|climbs?|increase|decrease|raise|lower|reduce|runs?|off|coast)\b[^.]{0,30}$/i
const compared = /^\s?(?:hot|cool|low|high|less|more|warm|cold|below|above|off|under|over|either|difference)/i

const toC = (n, isOven) => round(((n - 32) * 5) / 9, isOven && n >= 225 ? oven : 1)
const toF = (n, isOven) => round((n * 9) / 5 + 32, isOven && n >= 110 ? oven : 1)
const close = (a, b) => Math.abs(a - b) <= 8

function temperaturesIn(text) {
  const all = [...text.matchAll(temperature)].map((match) => {
    const [typed, digits, hasSign, name] = match
    const unit = name && (/^[f℉]/i.test(name) ? 'F' : 'C')
    return { start: match.index, end: match.index + typed.length, values: [Number(digits)], unit, hasSign: Boolean(hasSign) || /^(?:.{2,}|[℉℃])$/.test(name ?? '') }
  })
  // "325-350°F", "325 to 350", but not "350° - 45 min"
  const joined = []
  for (const next of all) {
    const before = joined.at(-1)
    const between = before && text.slice(before.end, next.start)
    const isPair = before?.values.length === 1 && (/^\s?(?:-|–|to|or)\s?$/.test(between) || (/^\s?and\s?$/.test(between) && /\bbetween\s?$/i.test(text.slice(0, before.start))))
    const [a, b] = [before?.values[0], next.values[0]]
    if (isPair && Math.abs(a - b) <= 100 && !(before.unit && next.unit && before.unit !== next.unit) && !(a >= 100 !== b >= 100 && b < a) && !notHeat.test(text.slice(next.end))) {
      joined[joined.length - 1] = { start: before.start, end: next.end, values: [a, b], unit: next.unit ?? before.unit, hasSign: before.hasSign || next.hasSign, bare: !before.hasSign && !before.unit }
    } else joined.push(next)
  }
  return joined.flatMap((one) => {
    const { start, end, values, unit, hasSign } = one
    const [before, after] = [text.slice(0, start), text.slice(end)]
    const sentence = before.split(/[.;!?]\s+(?=[A-Z])|\n/).at(-1)
    const rest = after.split(/[.;!?]/)[0]
    // The end of a phone number or a range that was not read, and "-10°F"
    if (/[-–−]\s?$/.test(before)) return []
    if (!unit && !hasSign && /^, ?\d{3}(?!\d)/.test(after)) return [] // "300, 325 or 350"
    if (!hasSign && /\d(?:°\s?[FC]?)?\s?(?:to|or|and)\s$/.test(before)) return []
    // "12 C popcorn" is cups
    if (unit === 'C' && !hasSign && (values[0] < 100 || !cooking.test(sentence + rest))) return []
    if (unit === 'F' && !hasSign && values[0] < 30) return []
    if (values.every((n) => n <= 75) && ((changes.test(sentence) && !/\b(?:to|at)(?: about)?\s?$/i.test(before)) || compared.test(after))) return []
    if (!unit && [45, 90, 180, 360].includes(values.at(-1)) && !/\boven\b/i.test(sentence.slice(-40)) && (turns.test(sentence.slice(-40)) || turns.test(rest.slice(0, 25)))) return []
    if (!unit && !hasSign) {
      // "Bake at 350", "a 375 oven", but not "350 g" or "bake 350 cookies"
      if (values.some((n) => n < 200 || n > 550 || n % 5) || notHeat.test(after)) return []
      if (!ovenNext.test(after) && !(cooking.test(sentence) && (leadsTo.test(before) || (/\bbetween\s?$/i.test(before) && values[1]) || thenTime.test(after)))) return []
    }
    const [byOven, byFood] = [last(ofOven, sentence), last(ofFood, sentence)]
    return [{ start, end, values, unit, isOven: ovenNext.test(after) || byOven > byFood || (byFood < 0 && values[0] >= 100) }]
  })
}

/** 'F' or 'C': what a recipe is written in, from all of its texts. Null when nothing says so, or both do. */
export function scaleOf(texts) {
  const all = texts.flatMap(temperaturesIn)
  const f = all.some((t) => t.unit === 'F' || (!t.unit && t.values[0] >= 275))
  return f === all.some((t) => t.unit === 'C') ? null : f ? 'F' : 'C'
}

// The numbers right beside a temperature: "350°F (180°C)", "180C/160C fan/350F".
const lettered = new RegExp(`(\\d{2,3})${degree}?${letter}`, 'giu')
function besideIt(text, start, end) {
  const [before, after] = [text.slice(Math.max(0, start - 36), start), text.slice(end, end + 36)]
  const near = [/(\d{2,3})[^\d\s.]?\s?[FC]?\s?[()/,]+\s?$/i.exec(before)?.[1], /^\s?[()/,]+\s?(?:or |about )?(\d{2,3})(?!\d)/.exec(after)?.[1]].filter(Boolean).map(Number)
  const clusters = [before.split(/[.;]\s/).at(-1), after.split(/[.;]\s/)[0]]
  const named = clusters.flatMap((part, i) =>
    [...part.matchAll(lettered)].map((m) => {
      const between = i ? part.slice(0, m.index) : part.slice(m.index + m[0].length)
      return { n: Number(m[1]), unit: /^[f℉]/i.test(m[2]) ? 'F' : 'C', isJoined: /[/(,]|\bor\b/.test(between) && !/\b(?:then|until|bake|reduce)\b/i.test(between) }
    }),
  ).filter((one) => one.isJoined)
  return { near, named }
}

function shownTemperature(text, show, scale, { start, end, values, unit, isOven }) {
  const { near, named } = besideIt(text, start, end)
  const numbers = [...near, ...named.map((one) => one.n)]
  const isLike = (convert) => numbers.some((n) => close(convert(values[0]), n))
  const paired = unit ? null : isLike(toC) ? 'F' : isLike(toF) ? 'C' : null
  const is = unit ?? paired ?? (values[0] >= 275 ? 'F' : scale)
  if (!is) return null
  const own = text.slice(start, end)
  const typed = /[℉℃]$/.test(own) ? own : `${own.match(/^.*\d/s)[0]}°${is}`
  const [other, convert] = is === 'F' ? ['C', toC] : ['F', toF]
  // "200C/180C fan" has no room for more
  const isListed = /\d\D{0,3}\/\s?$/.test(text.slice(Math.max(0, start - 8), start)) || /^\s?\/\s?\d/.test(text.slice(end))
  const hasBoth = isListed || isLike(convert) || named.some((one) => one.unit === other)
  if (show === 'typed' || hasBoth || (is === 'C' && show === 'metric')) return { start, end, typed }
  const [low, high] = values.map((n) => convert(n, isOven))
  return { start, end, typed, made: `${low}${high && high !== low ? `–${high}` : ''}°${other}` }
}

// ---- Sizes

const inch = `(?:${gap}-?${gap}(?:inch(?:es)?(?!\\p{L})|["”″])|(?<=\\d)in(?!\\p{L})|${gap}in\\.(?=${gap}(?:x|×|by|\\p{L})))`
const by = `${gap}-?${gap}(?:x|×|by)${gap}-?${gap}`
const range = `(?:${gap}[-–]${gap}|\\s(?:to|or)\\s)`
const words = Object.keys(inWords).join('|')
const size = new RegExp(`(?<![\\p{L}\\d.,/⁄'’]|\\p{L}-)(?:(${words})(?=[\\s-]${gap}inch)|${number})${inch}?(?:(?:${by}|${range})${number}${inch}?){0,2}(?:(?<=${inch})|(?!${inch}))`, 'giu')
const isInches = new RegExp(inch, 'iu')
const isBy = new RegExp(`${by}(?=\\d|${sign})`, 'iu')
const isRange = new RegExp(`${range}(?=\\d|${sign})`, 'iu')
const numbers = new RegExp(number, 'gu')
const kind = '(?:pans?|dish(?:es)?|tins?|sheets?|skillets?|casseroles?|mou?lds?|loaf|springform)'
const pan = new RegExp(`^\\s?-?\\s?(?:(?:inch(?:es)?|round|square|rectangular|rectangle|baking|cake|bread|loaf|tart|pie|quiche|bundt|tube|glass|metal|pyrex|ceramic|greased|buttered|oiled|lined|nonstick|non-stick|roasting|jelly|roll|jelly-roll|cookie|cast|iron|sauté|frying|removable-bottom)\\s){0,4}${kind}\\b`, 'i')
const isLength = /^\s?(?:long|wide|high|deep|apart|from|above|below)\b/i
const centimeters = /^\s?-?\s?(?:cms?|mms?|centimet|millimet)/i
const metricNext = /^[\s()/,]{0,3}(?:or |about )?[\d.,]+(?:\s?(?:x|×|by|-|–)\s?[\d.,]+){0,2}[\s-]?(?:cm|mm|centimet|millimet)/i
const metricBefore = /\d[\s-]?(?:cm|mm|centimet(?:er|re)s?|millimet(?:er|re)s?)[\s(/,]{1,3}(?:or )?$/i
// The number belongs to one before it: "8- or 9-inch", "two and a half inches"
const goesOn = new RegExp(`(?:(?:\\d|${sign}|\\b(?:${words}))-?\\s?(?:to|or|and|by|x|×|-|–)\\s?|\\b(?:of|half|quarters?)\\s|⁄\\s?)$`, 'iu')
const goesOnAfter = /^(?:\s(?:and a|or (?:two|three)\b)|\s?⁄)/i

const metric = (n) => (n < 1 ? [Math.round(n * 25.4), 'mm'] : [n < 4 ? round(n * 2.54, 0.5) : Math.round(n * 2.54), 'cm'])

function sizesIn(text) {
  const found = []
  for (const match of text.matchAll(size)) {
    const typed = match[0].trimEnd()
    const [start, end] = [match.index, match.index + typed.length]
    const [before, after] = [text.slice(Math.max(0, start - 60), start), text.slice(end, end + 90)]
    const [hasInches, crossed] = [isInches.test(typed), isBy.test(typed)]
    if (!hasInches && !crossed) continue
    if (centimeters.test(after) || metricNext.test(after) || metricBefore.test(before)) continue
    if (/["”″]$/.test(typed) && /["“][^"“”]*$/.test(before)) continue // "1905" is a name
    if (goesOn.test(before) || goesOnAfter.test(after)) continue
    if (crossed && isRange.test(typed)) continue // "1 - 9x13 pan"
    if (/\sinch$/i.test(typed) && /^-/.test(after)) continue // "3 inch-long pieces": three pieces
    // "4 1/2-inch slices": four slices, or four and a half inches
    if (new RegExp(`^\\d+ (?:\\d/\\d|${sign})`).test(typed) && !/inches$/i.test(typed) && !crossed && !pan.test(after) && !isLength.test(after)) continue
    const values = match[1] ? [inWords[match[1].toLowerCase()]] : [...typed.matchAll(numbers)].map(([n]) => valueOf(n))
    if (values.some((n) => !(n > 0) || n > 40)) continue
    const [first, second] = values
    // "a 9x13 pan" needs no inches, but "20 x 30 tin" is in centimeters
    if (!hasInches && !(pan.test(after) && first >= 4 && second >= 4 && Math.max(...values) <= 18)) continue
    // "2 x 9-inch pans", "2-9 inch pans": two pans
    if (values.length === 2 && Number.isInteger(first) && first <= 4 && second >= 6 && !/\sto\s|by|["”″].*["”″]|inch.*inch/i.test(typed)) continue
    const all = values.map(metric)
    const unit = all.every(([, one]) => one === 'mm') ? 'mm' : 'cm'
    const between = crossed ? ' × ' : (typed.match(/\s(?:to|or)\s/)?.[0] ?? '–')
    found.push({ start, end, typed, made: `${all.map(([n, one]) => (one === unit ? n : n / 10)).join(between)}${/-\s?inch$/i.test(typed) ? '-' : '\u00a0'}${unit}` })
  }
  return found
}

/**
 * `text` as it is shown. `show` is 'metric' for °C and centimeters, 'both' to have
 * them beside what was typed, or missing. `scale` comes from scaleOf().
 */
export function withMetric(text, show, scale) {
  const spots = [...temperaturesIn(text).map((t) => shownTemperature(text, show ?? 'typed', scale, t)).filter(Boolean), ...(show ? sizesIn(text) : [])].sort((a, b) => a.start - b.start)
  let [shown, at] = ['', 0]
  for (const { start, end, typed, made } of spots) {
    if (start < at) continue
    const before = text.slice(at, start)
    if (!made) shown += before + typed
    else if (show === 'both') shown += `${before}${typed} / ${from}${made}${to}`
    // "an 8-inch pan" becomes "a 20-cm pan"
    else shown += `${before.replace(/\b(a)n? $/i, /^(?:8|11|18)(?!\d)/.test(made) ? '$1n ' : '$1 ')}${from}${made}${to}`
    at = end
  }
  return shown + text.slice(at)
}

const named = /(?<!\b(?:dutch|fryer) )\boven\b|\bbak(?:es?|ing)\b|\broast(?:ing)?\b|\bpreheat/i
const elsewhere = /\b(?:air[ -]?fry\w*|grill|griddle|electric skillet|smoker|microwave|sugar|syrup|candy|caramel|saucepan|oil)\b/i
const ofCenter = /\b(?:intern\w*|interior|inside|cent(?:er|re)|thermometer|registers?|reads?)\b/i
/**
 * The one oven temperature in a recipe's steps, such as "350°F" or "325–350°F".
 * Null when there is none, or when any other number may be a second one, such as
 * "then drop it to 325" or "(325 for glass pans)".
 */
export function ovenIn(texts) {
  const scale = scaleOf(texts)
  const found = new Map()
  let others = texts.some((text) => /\b(?:lower|reduce|decrease|drop|increase|raise|turn(?: it)? (?:up|down))\b[^.]*(?:\b(?:oven|temp\w*)\b|\bby \d+ ?(?:°|deg))/i.test(text))
  for (const text of texts) {
    let left = text
    for (const { start, end, values, unit, isOven } of temperaturesIn(text)) {
      const sentence = `${text.slice(0, start).split(/[.;!?]\s+(?=[A-Z])|\n/).at(-1)}${text.slice(end).split(/[.;!?]\s/)[0]}`
      left = left.slice(0, start) + ' '.repeat(end - start) + left.slice(end)
      const is = unit ?? (values[0] >= 275 ? 'F' : scale)
      // Lower than any baking, such as the center of a roast or a warm place to rise
      if (values.at(-1) < (is === 'C' ? 105 : 220) && !(isOven && named.test(sentence) && is === 'C')) {
        if (values.at(-1) >= 200 && !ofCenter.test(sentence)) others = true
        continue
      }
      if (!is || !isOven || !named.test(sentence) || elsewhere.test(sentence)) others = true
      else found.set(`${values.join('–')}°${is}`, { is, value: values[0], isRange: values.length > 1 })
    }
    const loose = [...left.matchAll(/(?<![\d.,/$])([1-5]\d[05])(?![\d/]|[.,]\d|\s?(?:g|gr|grams?|ml|cal\w*|w|watts?|°?\s?F?\s?(?:in the|internal))\b)/g)].map(([, n]) => Number(n))
    if (loose.some((n) => n >= (scale === 'C' ? 110 : 225) && ![...found.values()].some((one) => one.value === n))) others = true
  }
  const all = [...found]
  // A recipe often says it twice: "350°F (180°C)"
  const isSame = all.length === 2 && all[0][1].is !== all[1][1].is && all.every(([, one]) => !one.isRange) && close(...all.map(([, { is, value }]) => (is === 'C' ? value : toC(value))))
  if (others || !all.length || (all.length > 1 && !isSame)) return null
  const [text, { is, value }] = all[0]
  return value < (is === 'C' ? 105 : 220) ? null : text
}
