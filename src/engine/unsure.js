// Purpose: finds the words that the photo reader was unsure of, so that they can
// be marked in the photo and in the text.
//
// Rules and pitfalls:
// - On 12 real pages, most words below this limit were wrong, and most wrong
//   words were below it. A mark is a hint: words without one can be wrong too.
// - The text was tidied, joined and cut after it was read. So the letters of both
//   are laid beside each other, and a mark goes on what stands in the same place.
// - A mark is the number of a word in the line. When the text is changed, use
//   marksAfter(), or the marks end up on other words.
const limit = 0.8
// Below this it is no better than a guess, and an amount is asked about.
const guess = 0.5
const wordsIn = (text) => [...text.matchAll(/\S+/g)].map((found) => ({ word: found[0], from: found.index, to: found.index + found[0].length }))
const hasNumber = /[\p{N}%/]/u

/** One entry for each place in a JavaScript string, where some signs take two. */
export const spread = (text, each) => [...text].flatMap((sign, i) => Array(sign.length).fill(each[i]))

/** The words of a line as it was read, each with `unsure`, and `guessed` if it is worse. `sure` has a number from 0 to 1 for each letter. */
export function readWords(text, sure = []) {
  const each = spread(text, sure)
  // A dot or comma only matters inside a number.
  const counts = (i) => /[^.,;:'"’”]/.test(text[i]) || (/\d/.test(text[i - 1]) && /\d/.test(text[i + 1]))
  return wordsIn(text).map((one) => {
    let least = 1
    if (/[\p{L}\p{N}%/]/u.test(one.word)) for (let i = one.from; i < one.to; i++) if (counts(i) && each[i] < least) least = each[i]
    return { ...one, unsure: least < limit, guessed: least < guess }
  })
}

/** Whether a number that a line starts with is a guess. A small fraction that was looked at again, `seen`, does not count. */
export function weakAmount(words, seen) {
  for (const { word, guessed } of words) {
    if (hasNumber.test(word)) {
      if (guessed && !(seen && /[^\d\s.,]/.test(word))) return true
    } else if (/\p{L}/u.test(word) && !/^(?:to|or)$/i.test(word)) return false
  }
  return false
}

// For each letter of `a`, the place of the same letter in `b`, or -1. As many as can be.
function matches(a, b) {
  const wide = b.length + 1
  const best = new Uint16Array((a.length + 1) * wide)
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) best[i * wide + j] = a[i] === b[j] ? best[(i + 1) * wide + j + 1] + 1 : Math.max(best[(i + 1) * wide + j], best[i * wide + j + 1])
  const found = []
  for (let i = 0, j = 0; i < a.length; i++) {
    while (j < b.length && a[i] !== b[j] && best[i * wide + j + 1] >= best[(i + 1) * wide + j]) j++
    found.push(j < b.length && a[i] === b[j] ? j++ : -1)
  }
  return found
}

/** The marks for `text`, which was made from these words. */
export function marksFor(text, words) {
  if (!words.some((word) => word.unsure)) return []
  const letters = wordsIn(text).flatMap(({ word }, n) => word.split('').map((letter) => ({ letter, n })))
  const where = matches(words.map(({ word }) => word).join(''), letters.map(({ letter }) => letter).join(''))
  const marks = new Set()
  let at = 0
  for (const { word, unsure } of words) {
    const [from, to] = [at, (at += word.length)]
    if (!unsure) continue
    // Everything between what is before the word and what comes after it.
    const start = where.slice(0, from).findLast((j) => j >= 0) ?? -1
    const end = where.slice(to).find((j) => j >= 0) ?? letters.length
    for (let j = start + 1; j < end; j++) marks.add(letters[j].n)
  }
  return [...marks].sort((a, b) => a - b)
}

/** The marks after `before` was changed to `after`: the same words keep theirs. */
export function marksAfter(before, after, marks = []) {
  const [a, b] = [before, after].map((text) => wordsIn(text).map(({ word }) => word))
  const most = Math.min(a.length, b.length)
  let start = 0
  while (start < most && a[start] === b[start]) start++
  let end = 0
  while (end < most - start && a.at(-1 - end) === b.at(-1 - end)) end++
  return marks.filter((n) => n < start || n >= a.length - end).map((n) => (n < start ? n : n + b.length - a.length))
}

/** The text in pieces, as { text, marked }. */
export function pieces(text, marks = []) {
  const out = []
  let from = 0
  for (const [n, one] of wordsIn(text).entries()) {
    if (!marks.includes(n)) continue
    if (one.from > from) out.push({ text: text.slice(from, one.from), marked: false })
    out.push({ text: one.word, marked: true })
    from = one.to
  }
  if (from < text.length) out.push({ text: text.slice(from), marked: false })
  return out
}

/** Without marks on numbers, once a person has looked at them. `first`: only on the one that the line starts with. */
export function withoutNumbers(text, marks = [], first = false) {
  const words = wordsIn(text)
  const from = first ? words.findIndex(({ word }) => !hasNumber.test(word)) >>> 0 : Infinity
  return marks.filter((n) => n >= from || !hasNumber.test(words[n]?.word))
}
