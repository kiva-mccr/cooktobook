// Purpose: finds the words that the photo reader was unsure of, so that they can
// be marked in the photo and in the text.
//
// Rules and pitfalls:
// - On 12 real pages, most words below this limit were wrong, and most wrong
//   words were below it. A mark is a hint: words without one can be wrong too.
// - The text was tidied, joined and cut after it was read. So a word is looked
//   up again in what became of it, and has no mark if it is not there any more.
// - A mark is kept as [word, how many of the same come before it]. It goes away
//   by itself when someone changes the word.
const limit = 0.8
// 1/4 became ¼, and 350°℉ became 350°F.
const plain = (word) => word.normalize('NFKC').replace(/⁄/g, '/').replace(/°+[CF]/g, (sign) => `°${sign.at(-1)}`)
const wordsIn = (text) => [...text.matchAll(/\S+/g)].map((found) => ({ word: found[0], from: found.index, to: found.index + found[0].length }))

/** The words of a line as it was read, each with `unsure`. `sure` has a number from 0 to 1 for each letter. */
export const readWords = (text, sure = []) => {
  // Some signs count as two in JavaScript.
  const each = [...text].flatMap((sign, i) => Array(sign.length).fill(sure[i] ?? 1))
  return wordsIn(text).map((one) => ({ ...one, unsure: [...one.word].length > 0 && /[\p{L}\p{N}%/]/u.test(one.word) && each.slice(one.from, one.to).some((p, i) => p < limit && /[^.,;:'"’”]/.test(one.word[i])) }))
}

/** The marks for `text`, which was made from these words. */
export function marksFor(text, words) {
  const now = wordsIn(text).map(({ word }) => word)
  const same = now.map(plain)
  const marks = []
  let next = 0
  for (const { word, unsure } of words) {
    // A word that was split over two lines is one word now.
    const start = word.length > 3 && word.endsWith('-') ? word.slice(0, -1) : null
    const at = same.findIndex((one, i) => i >= next && i < next + 8 && (one === plain(word) || (start && one.startsWith(start))))
    if (at < 0) continue
    next = at + 1
    if (unsure) marks.push([now[at], now.slice(0, at).filter((one) => one === now[at]).length])
  }
  return marks
}

/** The text in pieces, as { text, marked }. */
export function pieces(text, marks = []) {
  const seen = {}
  const out = []
  let from = 0
  for (const one of wordsIn(text)) {
    const before = (seen[`_${one.word}`] ??= 0)
    seen[`_${one.word}`]++
    if (!marks.some(([word, n]) => word === one.word && n === before)) continue
    if (one.from > from) out.push({ text: text.slice(from, one.from), marked: false })
    out.push({ text: one.word, marked: true })
    from = one.to
  }
  if (from < text.length) out.push({ text: text.slice(from), marked: false })
  return out
}

/** Without the marks on amounts, once a person has answered those. */
export const withoutAmounts = (marks) => marks?.filter(([word]) => !/[\p{N}%/]/u.test(word))
