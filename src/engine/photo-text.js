// Purpose: turns what the text reader found in a photo into lines that
// sort-text.js can sort, and decides which amounts a person must look at.
//
// Rules and pitfalls:
// - The reader knows ½ ¼ ¾, but no thirds or eighths: it reads ⅓ as ½, or as 3.
//   So every fraction gets a second look (see app/second-look.js), and settle()
//   compares the two. A wrong amount is worse than a question: in doubt, ask.
// - Lines are { text, box, tall }, where `box` is [left, top, right, bottom] in
//   the photo. The order they come in is not the reading order.
// - Only the start of a line gets the second look. A fraction further on is asked
//   about, also in a step.
// - `of` on a line says which lines of the photo it was made from, so that the
//   photo can be shown beside it.
import { sortText } from './sort-text.js'

const signs = { '½': '1/2', '¼': '1/4', '¾': '3/4', '⅓': '1/3', '⅔': '2/3', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8' }
/** The fractions offered to tap. */
export const fractions = ['⅛', '¼', '⅓', '½', '⅔', '¾']
const signOf = (upper, lower) => Object.keys(signs).find((sign) => signs[sign] === `${upper}/${lower}`)
const any = Object.keys(signs).join('')
const start = new RegExp(`^[\\d${any}/%⁄]+(?:\\s+(?:\\d/\\d|[${any}])\\d?)?`)

// A unit with nothing before it.
const lostAmount = /^(?:cups?|tsp|tbsp|teaspoons?|tablespoons?|oz|ounces?|lbs?|pounds?)\b/i

const tidy = (text) =>
  text
    .replace(/^[□☐口▢[\]|]\s*/u, '')
    .replace(/°?\s*℉/g, '°F')
    .replace(/^([^a-z]*?)Ib(s?)\b/, '$1lb$2')
    .replace(/(?<=\d)[oO](?=°|\b)/g, '0')
    .replace(/^(\d{1,2}[.)])(?=\p{L})/u, '$1 ')
    .replace(/\s+/g, ' ')
    .trim()

/** Whether a line starts with what may be an amount. Those get the second look. */
export const maybeAmount = (text) => start.test(tidy(text))

/** Reads "1½", "1 1/2", "11/2" (the reader drops that space) or "3". */
function valueOf(amount) {
  const sign = amount.match(new RegExp(`^(\\d*)\\s?([${any}])$`))
  if (sign) return { whole: Number(sign[1]), sign: sign[2] }
  const typed = amount.match(/^(?:(\d+)\s)?(\d+)\/(\d)$/)
  if (typed) {
    const stuck = !typed[1] && typed[2].length > 1
    const found = signOf(typed[2].slice(-1), typed[3])
    return found && (stuck || typed[2].length === 1) ? { whole: Number(stuck ? typed[2].slice(0, -1) : (typed[1] ?? 0)), sign: found } : null
  }
  return /^\d+$/.test(amount) ? { whole: Number(amount), sign: '' } : null
}

// "Warm cup of the stock" has lost its amount too.
const lostInside = /(?<!\b(?:one|two|three|half|third|quarter|each|per|the|another|heaped|level|scant|generous|measuring))\s(?:cup|tsp|tbsp|teaspoon|tablespoon) of\b/i

// "1.5 lb", "1,000 ml" and "12-15" are plain numbers, and "2. Stir" is a step.
const plain = /^\d+(?:[.,]\d+)+(?![\d/])|^\d{1,2}[.)]\s/

/**
 * The line with its amount, and whether to ask about it. `seen` is what the
 * second look found: { whole, upper, lower } for a small fraction, "typed" for
 * one in ordinary digits, "unclear", or undefined for none.
 */
export function settle(raw, seen) {
  const text = tidy(raw)
  const later = (rest) => new RegExp(`[${any}]`).test(rest) || lostInside.test(rest)
  const number = text.match(plain)?.[0]
  if (number) return { text, ask: later(text.slice(number.length)) }
  const amount = text.match(start)?.[0] ?? ''
  if (!amount) {
    // "l egg" is one egg, and "cup flour" has lost its amount.
    if (/^[lIi|]\s\p{L}+(?:\s\S+){0,2}$/u.test(text) && !/[.!?]$/.test(text)) return { text: `1${text.slice(1)}`, ask: true }
    return { text, ask: lostAmount.test(text) || later(text) }
  }
  const rest = text.slice(amount.length)
  const read = valueOf(amount)
  const sign = seen?.upper && signOf(seen.upper, seen.lower)
  let value = read
  // Only the start had a second look. A letter alone is a piece of the fraction.
  let ask = later(rest) || /^[%/\d]/.test(rest) || /^\s*[b-fh-km-z]\s/.test(rest)
  if (sign) {
    const apart = amount.match(/^(\d+)\s/)?.[1]
    const whole = seen.whole || Number(apart ?? 0)
    value = { whole, sign }
    // The whole number must be the same in both. Without one, what was read may
    // only be the fraction itself: "½", "1½3" for ⅓, "3/" or "34" for ¾.
    const itself = new RegExp(`^(?:[${any}]\\d?|${seen.upper}[${any}]/?\\d|${seen.upper}/?${seen.lower}|${seen.upper}/)$`)
    if (whole ? whole > 9 || !amount.startsWith(String(whole)) : !itself.test(amount)) ask = true
  } else if (!read || (seen === 'typed' ? !read.sign : seen || read.sign)) ask = true
  // "2 cup" and "133 cups" are misread fractions.
  if (value && value.whole + (value.sign ? 0.5 : 0) > 1 && /^\s*cup\b/.test(rest)) ask = true
  if (value && value.whole > 24 && /^\s*(?:cups?|tsp|tbsp|teaspoons?|tablespoons?)\b/i.test(rest)) ask = true
  return { text: value ? `${value.whole || ''}${value.sign}${/^\p{L}/u.test(rest) && !/^(?:k?g|[cdm]?l)\b/i.test(rest) ? ' ' : ''}${rest}` : text, ask }
}

/** Whether the only fraction of a line is at its start, where one can be tapped. */
export const canTap = (text) => (maybeAmount(text) || lostAmount.test(text)) && !plain.test(text) && !new RegExp(`[${any}]`).test(text.slice((text.match(start)?.[0] ?? '').length))

/**
 * Puts another fraction in a line: ("½ cup oil", "⅓") is "⅓ cup oil". A digit
 * before it may be a whole number or a piece of the fraction, and one may be
 * missing. Then the question stays open, for a person to compare.
 */
export function withFraction(text, sign) {
  const amount = text.match(start)?.[0] ?? ''
  const rest = text.slice(amount.length).trim()
  const digit = amount.match(/^\d(?!\/)/)?.[0] ?? ''
  const whole = /^cup\b/.test(rest) ? '' : digit
  return { text: `${whole}${sign} ${rest}`, ask: digit !== '' || /^(?:cups|teaspoons|tablespoons)\b/i.test(rest) }
}

const height = ({ box }) => box[3] - box[1]

/** Lines in the order a person reads them: one column after the other. */
export function inColumns(lines) {
  const columns = []
  for (const line of [...lines].sort((a, b) => a.box[1] - b.box[1])) {
    const [left, top, right] = line.box
    const above = columns
      .filter((column) => {
        const last = column.at(-1)
        const size = Math.max(line.tall, last.tall)
        return Math.min(right, last.box[2]) > Math.max(left, last.box[0]) && top - last.box[3] < size * 2.2 && Math.abs(left - last.box[0]) < size * 2.5
      })
      .sort((a, b) => b.at(-1).box[3] - a.at(-1).box[3])[0]
    if (above) above.push(line)
    else columns.push([line])
  }
  // Side by side goes from left to right, the rest from top to bottom. Each time
  // the next one is the leftmost of those that sit beside the highest.
  const out = []
  const rest = columns.map((all) => ({ all, top: all[0].box[1], bottom: all.at(-1).box[3], left: Math.min(...all.map((l) => l.box[0])) }))
  while (rest.length) {
    const highest = rest.reduce((a, b) => (b.top < a.top ? b : a))
    const beside = rest.filter((c) => c.top < highest.bottom - Math.min(highest.bottom - highest.top, c.bottom - c.top) * 0.3)
    const next = beside.reduce((a, b) => (b.left < a.left ? b : a))
    out.push(next.all)
    rest.splice(rest.indexOf(next), 1)
  }
  return out
}

// A line that ran to the edge of its column goes on in the next one.
function unbroken(column) {
  const left = Math.min(...column.map((l) => l.box[0]))
  const out = []
  for (const line of column) {
    const before = out.at(-1)
    const last = before?.last
    const near = last && line.box[1] - last.box[3] < last.tall * 0.9 && Math.abs(line.tall - last.tall) < last.tall * 0.35
    // How far its neighbours run. A title above them may run further.
    const right = Math.max(...column.filter((l) => Math.abs(l.tall - line.tall) < line.tall * 0.35).map((l) => l.box[2]))
    const full = last && last.box[2] - left > (right - left) * 0.7
    const goesOn = /^[\p{Ll}(]/u.test(line.text) || /(?:,|\b(?:and|or|the|of|a|with|to|in))$/.test(before?.text ?? '')
    if (near && full && goesOn && !maybeAmount(line.text) && !lostAmount.test(line.text)) Object.assign(before, { text: `${before.text} ${line.text}`, of: [...before.of, ...line.of], last: line })
    else out.push({ ...line, last: line })
  }
  return out
}

/** How sure the reader is of what it read, from 0 to 1. */
export const sureness = (items) => items.reduce((all, { score }) => all + score, 0) / (items.length || 1)

/**
 * How far to turn a photo clockwise before reading it again, or 0. The reader
 * turns a line that stands upright a quarter to the left. So it is sure of a
 * page that needs that, and reads nonsense in one that is the other way round.
 */
export function turnOf(items) {
  if (!items.length) return 0
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const upright = items.filter(({ corners: [a, b, , d] }) => far(a, d) > far(a, b) * 1.5).length
  const nonsense = sureness(items) < 0.8
  if (upright > items.length / 2) return nonsense ? 90 : 270
  return nonsense ? 180 : 0
}

// "Manual: 10 minutes" and "2 hours", which stand beside many recipes.
const timing = /^(?:[\p{L} ]+:\s*)?(?:about\s+)?(?:[\d½¼¾–-]+\s*(?:minutes?|mins?|hours?|hrs?)[\s,]*(?:and\s+)?)+$/iu

// The clock at the top of a phone, or the time of a photo.
const clock = /^\d{1,2}[:.]\d{2}(?:\s*[AP]M)?\W*\d?$/i

/**
 * Sorts the lines of one photo. `more` is for the second photo of a recipe,
 * which has no title of its own. Returns the lines of a recipe.
 */
export function sortPhoto(found, more = false) {
  const lines = found.map((line, i) => ({ ...line, ...settle(line.text, line.seen), of: [i] })).filter((line) => line.text && !clock.test(line.text))
  if (!lines.length) return []
  const asked = new Set(lines.flatMap((line) => (line.ask ? line.of : [])))
  const columns = inColumns(lines).map(unbroken)
  const all = columns.flat()
  // The title is the first line in the biggest letters, or a few of them. It is
  // bigger than the rest, and most amounts come after it: a website has other
  // big lines further down. Without such a line, a person chooses.
  const usual = [...all].sort((a, b) => a.tall - b.tall)[Math.floor((all.length - 1) / 2)].tall
  const amounts = all.map((line, i) => (maybeAmount(line.text) && !plain.test(line.text) ? i : -1)).filter((i) => i >= 0)
  const mayBe = (line, i) => /\p{L}{3}/u.test(line.text) && !maybeAmount(line.text) && !lostAmount.test(line.text) && line.tall > usual * 1.15 && amounts.filter((at) => at > i).length >= amounts.length / 2
  const biggest = Math.max(0, ...all.filter(mayBe).map((line) => line.tall))
  const from = more ? -1 : all.findIndex((line, i) => mayBe(line, i) && line.tall > biggest * 0.9)
  let to = from + 1
  while (from >= 0 && all[to] && all[to].tall > biggest * 0.8 && !maybeAmount(all[to].text) && all[to].box[1] - all[to - 1].box[3] < height(all[to])) to++
  const title = all.slice(Math.max(from, 0), to).map((line) => line.text).join(' ')
  const above = all.slice(0, Math.max(from, 0)).map(({ text, of }) => ({ kind: maybeAmount(text) ? 'ingredient' : 'skip', text, of }))
  const raw = [{ text: title || 'x', level: 1, list: '', gap: false }, ...all.slice(to).map(({ text, of }) => ({ text, of, level: 0, list: '', gap: false }))]
  const sorted = sortText(raw).flatMap((recipe) => recipe.lines).map((line, i) => (i > 0 && ['title', 'chapter'].includes(line.kind) ? { ...line, kind: 'heading' } : line))
  for (const line of sorted) if (['ingredient', 'step', 'heading'].includes(line.kind) && timing.test(line.text)) line.kind = 'note'
  // Without big letters, the title is the last short line above the amounts. What
  // else is there is not food: the buttons of a phone, or the top of the page.
  if (!title && !more) {
    const top = sorted.slice(1, Math.max(1, sorted.findIndex((line) => line.kind === 'ingredient' && maybeAmount(line.text)))).filter((line) => line.kind === 'ingredient')
    const name = top.findLast((line) => /^\p{Lu}[^:]*\p{L}{3}[^:]*$/u.test(line.text))
    for (const line of top) line.kind = line === name ? 'title' : 'skip'
    if (name) sorted.splice(1, 0, ...sorted.splice(sorted.indexOf(name), 1))
  }
  return [...sorted.slice(title ? 0 : 1), ...above].map((line) => (line.of?.some((i) => asked.has(i)) ? { ...line, ask: true } : line))
}
