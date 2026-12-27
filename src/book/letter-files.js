// Notes: letter-files.js.md
import lists from './letters.json'

const files = import.meta.glob('/node_modules/@fontsource/noto-sans-{arabic,hebrew,jp,kr,sc,tc}/files/*-{400,700}-normal.woff', {
  query: '?url',
  import: 'default',
  eager: true,
})

const pieces = Object.entries(lists).flatMap(([font, all]) =>
  Object.entries(all).map(([piece, codes]) => ({
    font,
    piece,
    stretches: codes.split(',').map((stretch) => stretch.split('-').map((code) => parseInt(code, 16))),
  })),
)
const kana = /[\p{Script=Hiragana}\p{Script=Katakana}]/u

/** Web addresses of the pieces that hold these letters, regular and bold. */
export function piecesFor(letters) {
  const chinese = ['sc', 'tc']
  const order = ['hebrew', 'arabic', ...(letters.some((letter) => kana.test(letter)) ? ['jp', ...chinese] : [...chinese, 'jp']), 'kr']
  const urls = new Set()
  for (const letter of letters) {
    const code = letter.codePointAt(0)
    const [best] = pieces
      .filter(({ stretches }) => stretches.some(([first, last = first]) => code >= first && code <= last))
      .sort((a, b) => order.indexOf(a.font) - order.indexOf(b.font))
    if (best)
      for (const weight of [400, 700])
        urls.add(files[`/node_modules/@fontsource/noto-sans-${best.font}/files/noto-sans-${best.font}-${best.piece}-${weight}-normal.woff`])
  }
  return [...urls].sort()
}
