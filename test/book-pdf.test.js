// Purpose: makes real PDFs and reads them back, so a change that breaks the
// template or loses text is caught.
//
// Rules and pitfalls:
// - Tests have no web server, so `fetch` reads the file from disk here.
import { readFile } from 'node:fs/promises'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { beforeAll, expect, test, vi } from 'vitest'
import { makePdf } from '../src/book/pdf.js'
import { sampleBook } from './data/sample-book.js'

beforeAll(() => {
  vi.stubGlobal('fetch', async (url) => new Response(await readFile(url.startsWith('/src/') || url.startsWith('/node_modules/') ? `.${url}` : url.replace('/@fs', ''))))
})

async function read(pdf) {
  const doc = await getDocument({ data: pdf.slice(), verbosity: 0 }).promise
  const pages = []
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n)
    const { items } = await page.getTextContent()
    pages.push({ size: page.view.slice(2).map(Math.round), text: items.map((i) => i.str + (i.hasEOL ? ' ' : '')).join('').replace(/\s+/g, ' ') })
  }
  return pages
}
const print = async (options, book = sampleBook()) => read(await makePdf(book, options))

test.each([
  ['kitchen-legible', 'us-letter', [612, 792], '113 g butter, melted'],
  ['kitchen-legible', 'a4', [595, 842], '113 g butter, melted'],
  ['editorial', 'us-letter', [612, 792], '(113 g) butter, melted'],
  ['editorial', 'a4', [595, 842], '(113 g) butter, melted'],
])('%s on %s', async (style, paper, size, butter) => {
  const pages = await print({ style, paper, title: 'The Kitchen Binder' })
  expect(pages.every((p) => p.size.join() === size.join())).toBe(true)
  expect(pages[0].text).toContain('The Kitchen Binder')
  expect(pages[1].text).toContain('How to measure')
  expect(pages[2].text).toMatch(/Contents.*Banana bread[. ]*4/)
  expect(pages[3].text).toContain(butter)
  expect(pages[3].text).toMatch(/1 1⁄2 cups \(?180 g/)
})

test('a long recipe continues on a second page, under its name', async () => {
  const pages = await print()
  const [first, second, next] = pages.slice(4)
  expect(first.text).toContain('Overnight cinnamon rolls')
  expect(second.text).toMatch(/^\s*Overnight cinnamon rolls, continued/)
  expect(second.text).toContain('Beat the cream cheese')
  expect(next.text).toContain('Buttermilk pancakes')
})

test('a binder has a contents list but no page numbers', async () => {
  const pages = await print({ binding: 'binder' })
  expect(pages[2].text.trim()).toMatch(/^Contents BREADS Banana bread Overnight cinnamon rolls/)
  expect(pages[3].text).toMatch(/Breads\s*Banana bread\s*$/)
  expect(pages.at(-2).text).toMatch(/Index by title Banana bread[. ]*Breads/)
})

test('awkward recipes print whole', async () => {
  const words = Array.from({ length: 1500 }, (_, i) => `word${i}`)
  const pages = await print(
    {},
    sampleBook([
      { title: '#panic("no") *Crème* & $x$', ingredients: Array.from({ length: 90 }, (_, i) => `${i + 1} cups item${i}x`).join('\n'), steps: words.join(' '), notes: [['step', 0, 'warning', `${words.join(' ').replaceAll('word', 'care')}`]] },
      { title: 'Nothing but a name' },
      { title: 'Only steps', steps: 'Bake in a 9″ pan.\nCook 1/2 cup at a time.' },
    ]),
  )
  const all = pages.map((p) => p.text).join(' ')
  expect(all).toContain('#panic("no") *Crème* & $x$')
  for (let i = 0; i < 90; i++) expect(all).toContain(`item${i}x`)
  for (let i = 0; i < 1500; i++) expect(all.includes(`word${i}`) && all.includes(`care${i}`), `word ${i}`).toBe(true)
  expect(all).toContain('9″ pan')
  expect(all).toContain('1⁄2 cup at a time')
})
