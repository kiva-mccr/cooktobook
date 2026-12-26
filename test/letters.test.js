// Purpose: checks that emoji and other alphabets really print, with a font that
// has them, and that other books fetch nothing for it.
//
// Rules and pitfalls:
// - Text read back from a PDF is right even where an empty box is printed. So
//   these tests look at which font each text is in.
import { readFile } from 'node:fs/promises'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { hasEmoji, isRightToLeft, lettersFor } from '../src/book/letters.js'
import { bookPages } from '../src/book/pages.js'
import { makePdf } from '../src/book/pdf.js'
import { bookOf } from '../src/book/sample.js'
import { sampleBook } from './data/sample-book.js'

let fetched = []
beforeAll(() => {
  vi.stubGlobal('fetch', async (url) => {
    fetched.push(url)
    return new Response(await readFile(url.startsWith('/src/') || url.startsWith('/node_modules/') ? `.${url}` : url.replace('/@fs', '')))
  })
})
beforeEach(() => (fetched = []))

/** The texts on the recipe's page: [{ str, font, x }]. */
async function printed(recipe, options) {
  const doc = await getDocument({ data: await makePdf(bookOf([recipe]), options), verbosity: 0, fontExtraProperties: true }).promise
  const page = await doc.getPage(4)
  await page.getOperatorList()
  const { items } = await page.getTextContent()
  return items.filter((i) => i.str.trim()).map((i) => ({ str: i.str, font: page.commonObjs.get(i.fontName).name, x: i.transform[4], width: i.width }))
}
const fontOf = (texts, part) => texts.find((t) => t.str.includes(part))?.font

test.each([
  ['Japanese', '肉じゃが', '玉ねぎ 1個', 'NotoSansJP'],
  ['Chinese', '番茄炒蛋', '鸡蛋 4个', 'NotoSansSC'],
  ['Korean', '김치찌개', '두부 1모', 'NotoSansKR'],
  ['Hebrew', 'חלה', '2 ביצים', 'NotoSansHebrew'],
  ['Arabic', 'حمص', '2 كوب حمص', 'NotoSansArabic'],
])('%s letters print, regular and bold', async (_, title, ingredients, font) => {
  const texts = await printed({ title, ingredients, steps: `${title}.` })
  const fonts = new Set(texts.map((t) => t.font).filter((name) => name.includes(font)))
  expect(fonts.size, [...new Set(texts.map((t) => `${t.str} ${t.font}`))].join('\n')).toBeGreaterThanOrEqual(2)
  expect(fetched.filter((url) => url.endsWith('.woff')).length).toBeLessThan(40)
})

test('emoji print in black, also with a skin tone and as a number', async () => {
  const texts = await printed({ title: 'Cake 🎂', ingredients: '1️⃣ 1 cup milk', steps: 'Well done 👍🏽 all.' }, { style: 'editorial' })
  for (const sign of ['🎂', '1️', '👍']) expect(fontOf(texts, sign), sign).toContain('NotoEmoji')
  expect(fetched.filter((url) => url.endsWith('.woff'))).toEqual([])
})

test('a book without them fetches nothing more', async () => {
  await makePdf(sampleBook())
  expect(fetched.filter((url) => /Noto|noto/.test(url))).toEqual([])
  for (const text of ['', 'crème brûlée', 'Philadelphia™ at 350°F → “½ cup” – 2 × 3″', 'Борщ', '©®']) expect(await lettersFor(text), text).toEqual({ names: [], pieces: [] })
})

test('kana decides whether shared letters are drawn the Japanese way', async () => {
  const from = async (text) => (await lettersFor(text)).pieces.map((url) => url.match(/noto-sans-(\w+)-/)[1])
  expect(new Set(await from('肉'))).toEqual(new Set(['sc']))
  expect(new Set(await from('肉じゃが'))).toEqual(new Set(['jp']))
  expect(new Set(await from('じゃ鸡'))).toEqual(new Set(['jp', 'sc']))
})

test('which texts have emoji or run from the right', () => {
  expect(['🥚', '❤️', '2️⃣', '🇮🇹'].every(hasEmoji)).toBe(true)
  expect(['™', '©', '12 #*', '½'].some(hasEmoji)).toBe(false)
  expect(isRightToLeft('חלה with a bit')).toBe(false)
  expect(isRightToLeft('חלה לשבת 2 cups')).toBe(true)
  expect(isRightToLeft('')).toBe(false)
})

test('a Hebrew recipe runs from the right, with amounts on the right side of their words', async () => {
  const hebrew = { title: 'חלה', ingredients: '2 ביצים\n2 1/2 cups all-purpose flour (sifted)', steps: 'מערבבים את הקמח והסוכר בקערה גדולה ואופים 35 דקות.', yield: '2 חלות' }
  const texts = await printed(hebrew)
  const at = (part) => texts.find((t) => t.str.includes(part))
  expect(at('INGREDIENTS').x).toBeGreaterThan(306)
  expect(at('ביצים'), 'words can be searched').toBeDefined()
  // Hebrew: the number is right of its word. English: it stays on the left.
  expect(at('חלות').x).toBeLessThan(at('Makes').x)
  expect(at('cups').x).toBeGreaterThan(Math.min(...texts.filter((t) => t.str.trim().startsWith('2')).map((t) => t.x)))
  expect(at('300').x).toBeGreaterThan(at('cups').x)
  const [chapter] = bookPages(bookOf([hebrew, { title: 'Bread', ingredients: '1 cup water', steps: 'Bake.' }])).chapters
  expect(chapter.recipes.map((r) => r.rtl)).toEqual([undefined, true])
  expect('rtl' in chapter.recipes[0]).toBe(false)
})
