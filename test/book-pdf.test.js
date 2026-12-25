// Purpose: makes real PDFs and reads them back, so a change that breaks the
// template or loses text is caught.
//
// Rules and pitfalls:
// - Tests have no web server, so `fetch` reads the file from disk here.
import { readFile } from 'node:fs/promises'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { beforeAll, expect, test, vi } from 'vitest'
import { sheetCount } from '../src/app/maker.jsx'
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
  const pdf = await makePdf(sampleBook(), { style, paper, title: 'The Kitchen Binder' })
  const pages = await read(pdf)
  expect(sheetCount(pdf)).toBe(pages.length)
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
  expect(pages[3].text.trim()).toBe('Contents BREAKFAST Buttermilk pancakes')
  expect(pages[5].text).toMatch(/Breads\s*Banana bread\s*$/)
  expect(pages.at(-2).text).toMatch(/Index by title Banana bread[. ]*Breads/)
})

test('only the changed sheets print, the same as in the whole binder', async () => {
  const whole = (await print({ binding: 'binder' })).map((p) => p.text)
  const contents = [{ name: 'Cookies', titles: ['Oatmeal raisin cookies'] }]
  const some = await print({ binding: 'binder', only: { recipes: ['oatmeal-raisin-cookies', 'overnight-cinnamon-rolls'], contents, measuring: [], index: [] } })
  expect(some.map((p) => whole.indexOf(p.text))).toEqual([4, 6, 7, 9])
  const index = await print({ binding: 'binder', only: { recipes: [], contents: [], measuring: [{ title: 'Buns', measures: 'metric' }], index: ['banana-bread'] } })
  expect(index[0].text).toMatch(/How to measure.*250 mL/)
  expect(index[1].text).toMatch(/Index by title Banana bread[. ]*Breads\s*$/)
  expect(index[2].text).toMatch(/Index by ingredient.*Bananas? Banana bread, Breads/)
  expect(index).toHaveLength(3)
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

test('long notes on ingredients, and notes of many short lines, print whole', async () => {
  const list = (name, n, join) => Array.from({ length: n }, (_, i) => `${name}${i}x`).join(join)
  const book = sampleBook([
    { title: 'A title so long that it needs two lines at the top of the next page, because the cook wrote down everything there was to say about it', ingredients: `1 cup milk\n${list('salt', 700, ' ')}`, steps: 'Stir.', notes: [['ingredient', 0, 'warning', list('care', 800, ' ')], ['step', 0, 'warning', list('step', 90, '\n')], ['recipe', 0, 'warning', list('note', 90, '\n')]] },
  ])
  const all = (await print({}, book)).map((p) => p.text).join(' ')
  for (const [name, n] of [['salt', 700], ['care', 800], ['step', 90], ['note', 90]]) for (let i = 0; i < n; i++) expect(all.includes(`${name}${i}x`), `${name} ${i}`).toBe(true)
})

test('a section name used twice keeps its place', async () => {
  const pages = await print({}, sampleBook([{ title: 'Pie', ingredients: 'Crust:\n1 cup flour\nFilling:\n3 apples\nCrust:\n1 egg white' }]))
  expect(pages[3].text).toMatch(/Crust.*flour.*Filling.*apples.*Crust.*egg white/)
})

test.each(['kitchen-legible', 'editorial'])('a scaled recipe prints on its own page: %s', async (style) => {
  const cake = () => sampleBook([{ title: 'Cake', category: 'Cakes', yield: '1 cake', ingredients: '3 eggs\n1/3 cup zest', steps: 'Mix.' }])
  const half = await print({ style, batch: 0.5, binding: 'bound' }, cake())
  expect(half).toHaveLength(1)
  expect(half[0].text).toMatch(/Cake.*Half batch\. Only the ingredient list is scaled.*1 1⁄2 eggs.*Round up or down.*2 tbsp \+ 2 tsp zest.*Mix/)
  const whole = await print({ style, batch: 1 }, cake())
  expect(whole).toHaveLength(1)
  expect(whole[0].text).not.toContain('batch')
})
