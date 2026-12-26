// Purpose: finds the fonts for what the book fonts lack: emoji, and Chinese,
// Japanese, Korean, Hebrew and Arabic letters.
//
// Rules and pitfalls:
// - A book without them must download nothing more, so letter-files.js, which
//   lists over a thousand files, is only loaded when it is needed.
// - Typst itself takes the first font that has a letter, so nothing in book.typ
//   names these fonts.
// - Emoji come from one whole font. Cut in pieces, a hand and its skin tone can be
//   in different ones, and then the hand is lost.
const emoji = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/gu
/** Signs such as ™ and © also count as emoji in Unicode, but the book fonts have them. */
export const hasEmoji = (text) => (text.match(emoji) ?? []).some((sign) => sign >= '\u2190' || sign === '\u20e3')

const rightToLeft = /[\u0590-\u06ff\u0750-\u077f\ufb1d-\ufdff\ufe70-\ufefc]/g
export const hasRightToLeft = (text) => text.search(rightToLeft) >= 0
/** Whether most of its letters are Hebrew or Arabic. */
export const isRightToLeft = (text) => (text.match(rightToLeft)?.length ?? 0) > (text.match(/\p{Script=Latin}/gu)?.length ?? 0)

const others = /[\u0590-\u06ff\u0750-\u077f\u1100-\u11ff\u2e80-\ud7ff\uf900-\ufdff\ufe30-\ufe4f\ufe70-\ufefc\uff00-\uffef\u{20000}-\u{3ffff}]/gu

/** The fonts to add for this text: names of files in ./fonts, and web addresses of .woff files. */
export async function lettersFor(text) {
  const letters = [...new Set(text.match(others))]
  const pieces = letters.length ? (await import('./letter-files.js')).piecesFor(letters) : []
  return { names: hasEmoji(text) ? ['NotoEmoji-400'] : [], pieces }
}
