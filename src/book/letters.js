// Notes: letters.js.md
export const ours =
  /[\u2010-\u2015\u2018-\u201a\u201c-\u201e\u2020-\u2022\u2026\u2030\u2032\u2033\u2039\u203a\u2044\u2113\u2116\u2122\u2126\u212e\u2150\u2151\u2153-\u215e\u2190-\u2199\u21a9\u21aa\u21b0-\u21b3\u21b6\u21b7\u21ba\u21bb\u21c4\u21c6\u2202\u2206\u220f\u2211\u2212\u2215\u2219\u221a\u221e\u222b\u2236\u2248\u2260\u2264\u2265\u25ca\u2713\u274c\u2b0e-\u2b11]/
const emoji = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u
export const hasEmoji = (text) => [...new Set(text)].some((sign) => sign > '\u2000' && emoji.test(sign) && !ours.test(sign))

const rightToLeft = /[\u0590-\u06ff\u0750-\u077f\ufb1d-\ufdff\ufe70-\ufefc]/g
export const hasRightToLeft = (text) => text.search(rightToLeft) >= 0
/** Whether most of its letters are Hebrew or Arabic. */
export const isRightToLeft = (text) => (text.match(rightToLeft)?.length ?? 0) > (text.match(/\p{Script=Latin}/gu)?.length ?? 0)

const others =
  /[\u0590-\u06ff\u0750-\u077f\u1100-\u11ff\u2010-\u2027\u2030-\u205e\u2100-\ud7ff\uf900-\ufdff\ufe30-\ufe4f\ufe70-\ufefc\uff00-\uffef\u{20000}-\u{3ffff}]/u

/** The fonts to add for this text: names of files in ./fonts, and web addresses of .woff files. */
export async function lettersFor(text) {
  const letters = [...new Set(text)].filter((sign) => others.test(sign) && !emoji.test(sign) && !ours.test(sign))
  const pieces = letters.length ? (await import('./letter-files.js')).piecesFor(letters) : []
  return { names: hasEmoji(text) ? ['NotoEmoji-400'] : [], pieces }
}
