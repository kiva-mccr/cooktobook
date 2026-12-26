// Purpose: knows which piece of the Noto Sans fonts holds a letter. Only
// letters.js uses it.
//
// Rules and pitfalls:
// - @fontsource cuts a font into about a hundred pieces, and unicode.json says
//   which letters are in each. Stay on version 5: version 6 has no pieces, so one
//   Chinese letter would cost megabytes.
// - Chinese and Japanese share letters that are drawn differently. Kana anywhere
//   in the book means Japanese, and only what that font lacks is taken from the
//   Chinese ones. So a book with both languages can mix the two shapes.
import arabic from '@fontsource/noto-sans-arabic/unicode.json'
import hebrew from '@fontsource/noto-sans-hebrew/unicode.json'
import japanese from '@fontsource/noto-sans-jp/unicode.json'
import korean from '@fontsource/noto-sans-kr/unicode.json'
import simplified from '@fontsource/noto-sans-sc/unicode.json'
import traditional from '@fontsource/noto-sans-tc/unicode.json'

const files = import.meta.glob('/node_modules/@fontsource/noto-sans-{arabic,hebrew,jp,kr,sc,tc}/files/*-{400,700}-normal.woff', { query: '?url', import: 'default', eager: true })

const font = (name, pieces) => ({
  name,
  pieces: Object.entries(pieces).map(([piece, ranges]) => ({
    piece: piece.replace(/[[\]]/g, ''),
    ranges: ranges.split(',').map((range) => range.trim().slice(2).split('-').map((code) => parseInt(code, 16))),
  })),
})
const [ar, he, jp, kr, sc, tc] = Object.entries({ arabic, hebrew, jp: japanese, kr: korean, sc: simplified, tc: traditional }).map(([name, pieces]) => font(name, pieces))

const holds = (code) => ({ ranges }) => ranges.some(([first, last = first]) => code >= first && code <= last)

/** Web addresses of the pieces that hold these letters, regular and bold. */
export function piecesFor(letters) {
  const fonts = letters.some((letter) => /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(letter)) ? [he, ar, jp, kr, sc, tc] : [he, ar, sc, tc, jp, kr]
  const urls = new Set()
  for (const letter of letters) {
    for (const { name, pieces } of fonts) {
      const found = pieces.find(holds(letter.codePointAt(0)))
      if (!found) continue
      for (const weight of [400, 700]) urls.add(files[`/node_modules/@fontsource/noto-sans-${name}/files/noto-sans-${name}-${found.piece}-${weight}-normal.woff`])
      break
    }
  }
  return [...urls].sort()
}
