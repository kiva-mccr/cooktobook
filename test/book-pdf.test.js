// Purpose: makes real PDFs and reads them back, so a change that breaks the
// template or loses text is caught.
//
// Rules and pitfalls:
// - Tests have no web server, so `fetch` reads the file from disk here.
import { readFile } from 'node:fs/promises'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { beforeAll, expect, test, vi } from 'vitest'
import { findLinks } from '../src/app/links.js'
import { sheetCount } from '../src/app/maker.jsx'
import { wholeBook } from '../src/app/store.js'
import { makePdf, setPages } from '../src/book/pdf.js'
import { makeRecipe } from '../src/engine/recipe.js'
import { sampleBook } from './data/sample-book.js'

beforeAll(() => {
  vi.stubGlobal(
    'fetch',
    async (url) =>
      new Response(await readFile(url.startsWith('/src/') || url.startsWith('/node_modules/') ? `.${url}` : url.replace('/@fs', ''))),
  )
})

async function read(pdf) {
  const doc = await getDocument({ data: pdf.slice(), verbosity: 0 }).promise
  const pages = []
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n)
    const { items } = await page.getTextContent()
    pages.push({
      items,
      size: page.view.slice(2).map(Math.round),
      text: items
        .map((i) => i.str + (i.hasEOL ? ' ' : ''))
        .join('')
        .replace(/\s+/g, ' '),
    })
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

test.each(['kitchen-legible', 'editorial'])('the end of a recipe is never alone on the next page: %s', async (style) => {
  const steps = (n) => Array.from({ length: n }, (_, i) => `Step number ${i + 1}x.`).join('\n')
  const long = Array.from({ length: 75 }, () => 'knead').join(' ')
  const ends = {
    // What each kind of recipe must have on its last page, when that is not its first.
    From: [{ source: 'Grandpa' }, (n) => [`number ${n - 1}x`, `number ${n}x`, 'From Grandpa']],
    Step: [{}, (n) => [`number ${n - 1}x`, `number ${n}x`]],
    Note: [{ source: 'Grandpa', notes: [['recipe', 0, 'tip', 'Freezes well.']] }, () => ['NOTES', 'Freezes well.', 'From Grandpa']],
    Long: [{ source: 'Grandpa', last: `\n${long} well` }, () => ['knead well', 'From Grandpa']],
  }
  const counts = Array.from({ length: 20 }, (_, i) => i + 16)
  const recipes = Object.entries(ends).flatMap(([name, [{ last = '', ...rest }]]) =>
    counts.map((n) => ({ title: `${name} ${n}`, ingredients: '1 egg', steps: steps(n) + last, ...rest })),
  )
  const pages = await print({ style }, sampleBook(recipes))
  for (const [name, [, expected]] of Object.entries(ends)) {
    const last = counts.map((n) => [n, pages.find((p) => p.text.trim().startsWith(`${name} ${n}, continued`))]).filter(([, page]) => page)
    expect(last.length, name).toBeGreaterThan(2)
    expect(last.length, name).toBeLessThan(counts.length) // so some just fit, and one just does not
    for (const [n, page] of last) for (const text of expected(n)) expect(page.text).toContain(text)
  }
})

test.each(['kitchen-legible', 'editorial'])('gaps close a little when that keeps a recipe on one page: %s', async (style) => {
  const recipe = (n) => ({
    title: `Stew ${n}`,
    source: 'Grandpa',
    ingredients: '1 onion',
    steps: Array.from({ length: n }, (_, i) => `Cook number ${i + 1}x${' and stir'.repeat(6)}.`).join('\n'),
  })
  const counts = Array.from({ length: 26 }, (_, i) => i + 10)
  const pages = await print({ style }, sampleBook(counts.map(recipe)))
  const steps = (n) => {
    const own = pages.filter((p) => p.text.includes(`Stew ${n}`) && p.text.includes('number'))
    const rows = own[0].items.filter((i) => /number \d+x/.test(i.str))
    return { pages: own.length, gap: rows[0].transform[5] - rows[1].transform[5], size: rows[0].height }
  }
  const all = counts.map(steps)
  const usual = all[0]
  const closer = all.filter((r) => r.gap < usual.gap - 0.1)
  expect(closer.length).toBeGreaterThan(1)
  // The gap is a part of the distance between two steps, so that shrinks by less.
  for (const r of closer) expect([r.pages, r.gap > usual.gap * 0.8]).toEqual([1, true])
  for (const r of all) expect(r.size).toBeCloseTo(usual.size)
  const long = all.filter((r) => r.pages > 1)
  expect(long.length).toBeGreaterThan(1)
  for (const r of long) expect(r.gap).toBeCloseTo(usual.gap)
})

test('no empty page follows a full one when a recipe is printed alone', async () => {
  for (let n = 17; n < 27; n++) {
    const steps = Array.from({ length: n }, (_, i) => `Step number ${i + 1}x.`).join('\n')
    const pages = await print({ batch: 0.5 }, sampleBook([{ title: 'Buns', ingredients: '3 eggs\n1 cup flour', steps }]))
    for (const page of pages) expect(page.text, `${n} steps`).toMatch(/number \d+x/)
  }
})

test('a long end of a recipe still fills the page before it', async () => {
  const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ')
  const source = 'Grandpa'
  const few = 'Stir.\n'.repeat(6)
  const pages = await print(
    {},
    sampleBook(
      [
        { title: 'One step', source, steps: words(320) },
        { title: 'Long then short', source, steps: `${words(300)}\nEat.` },
        { title: 'Long note', source, notes: [['recipe', 0, 'tip', words(350)]] },
        { title: 'Steps, then a long one', source, steps: few + words(320) },
        {
          title: 'Notes on the last steps',
          source,
          steps: `${few}Bake.\nEat.`,
          notes: [
            ['step', 6, 'tip', words(130)],
            ['step', 7, 'tip', words(130)],
          ],
        },
      ].map((r) => ({ ingredients: '1 egg', ...r })),
    ),
  )
  for (const title of ['One step', 'Long then short', 'Long note', 'Steps, then a long one', 'Notes on the last steps']) {
    const first = pages.findIndex((p) => p.text.includes(title) && p.text.includes('1 egg'))
    expect(pages[first].text, title).toContain('word100 ')
    expect(pages[first + 2].text, title).not.toContain(`${title}, continued`)
  }
})

test('a short step with many line breaks keeps its end', async () => {
  const book = sampleBook()
  book.steps[0].text = `${'mix\n'.repeat(70)}the very end`
  expect((await print({}, book)).map((p) => p.text).join(' ')).toContain('the very end')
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
  const some = await print({
    binding: 'binder',
    only: { recipes: ['oatmeal-raisin-cookies', 'overnight-cinnamon-rolls'], contents, measuring: [], index: [] },
  })
  expect(some.map((p) => whole.indexOf(p.text))).toEqual([4, 6, 7, 9])
  const index = await print({
    binding: 'binder',
    only: { recipes: [], contents: [], measuring: [{ title: 'Buns', measures: 'metric' }], index: ['banana-bread'] },
  })
  expect(index[0].text).toMatch(/How to measure.*250 mL/)
  expect(index[1].text).toMatch(/Index by title Banana bread[. ]*Breads\s*$/)
  expect(index[2].text).toMatch(/Index by ingredient.*Bananas? Banana bread, Breads/)
  expect(index).toHaveLength(3)
})

test.each(['kitchen-legible', 'editorial'])('section pages: %s', async (style) => {
  const text = async (options) => (await print({ style, ...options })).map((p) => p.text.trim())
  const plain = await text({ binding: 'binder' })
  const names = await text({ binding: 'binder', sections: 'name' })
  expect(names.filter((t) => ['Breads', 'Breakfast', 'Cookies'].includes(t))).toEqual(['Breads', 'Breakfast', 'Cookies'])
  expect(names.filter((t) => t.startsWith('Contents'))).toHaveLength(3)
  expect(names).toHaveLength(plain.length + 3)
  expect(names[names.indexOf('Breads') + 1]).toMatch(/^BREADS Banana bread/)

  const lists = await text({ binding: 'binder', sections: 'list' })
  expect(lists).toHaveLength(plain.length + 1)
  expect(lists[2]).toMatch(/^Contents BREADS Banana bread Overnight cinnamon rolls BREAKFAST Buttermilk pancakes COOKIES/)
  expect(lists[3]).toBe('Breads Banana bread Overnight cinnamon rolls')
  expect(lists[4]).toMatch(/^BREADS Banana bread/)

  const bound = await text({ sections: 'list' })
  expect(bound[2]).toMatch(/^Contents.*Banana bread[. ]*5/)
  expect(bound[3]).toMatch(/^Breads Banana bread[. ]*5 Overnight cinnamon rolls[. ]*6 4$/)
})

test('a section page of a long chapter stays one page, and changed ones print the same alone', async () => {
  const titles = Array.from({ length: 31 }, (_, i) => `Salad ${i + 1}`)
  const book = sampleBook(titles.map((title) => ({ title, category: 'Vegetables, salads and things on the side' })))
  const options = { binding: 'binder', sections: 'list' }
  const pages = await print(options, book)
  for (const title of titles) expect(pages[3].text).toContain(title)
  const name = 'Vegetables, salads and things on the side'
  const alone = await print(
    {
      ...options,
      only: {
        recipes: [],
        contents: [
          { name, titles },
          { name: 'Gone from the recipes', titles: ['Old one'] },
          { name: 'Unchanged', titles: ['Same'] },
        ],
        sections: [name, 'Gone from the recipes'],
        measuring: [],
        index: [],
      },
    },
    book,
  )
  expect(`${alone[0].text} ${alone[1].text}`).toMatch(/^ *Contents.*Salad 31.*Old one.*Same/s)
  expect(alone.slice(2).map((p) => p.text.trim())).toEqual(['Gone from the recipes Old one', pages[3].text.trim()])
  const named = await print(
    { ...options, sections: 'name', only: { recipes: [], contents: [], sections: [name], measuring: [], index: [] } },
    book,
  )
  expect(named.map((p) => p.text.trim())).toEqual([name])
})

test('a chapter list longer than a page reads in order, and a very long word stays whole', async () => {
  const titles = Array.from({ length: 80 }, (_, i) => `Salad ${i + 10}x`)
  const category = 'Weihnachtsplätzchenrezeptesammlung'
  const pages = await print({ binding: 'binder', sections: 'list' }, sampleBook(titles.map((title) => ({ title, category }))))
  const from = pages.findIndex((p) => p.text.trim().startsWith(category))
  expect(`${pages[from].text} ${pages[from + 1].text}`.match(/Salad \d+x/g)).toEqual(titles)
})

test('awkward recipes print whole', async () => {
  const words = Array.from({ length: 1500 }, (_, i) => `word${i}`)
  const pages = await print(
    {},
    sampleBook([
      {
        title: '#panic("no") *Crème* & $x$',
        source: 'Grandpa',
        ingredients: Array.from({ length: 90 }, (_, i) => `${i + 1} cups item${i}x`).join('\n'),
        steps: words.join(' '),
        notes: [['step', 0, 'warning', `${words.join(' ').replaceAll('word', 'care')}`]],
      },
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
    {
      title:
        'A title so long that it needs two lines at the top of the next page, because the cook wrote down everything there was to say about it',
      ingredients: `1 cup milk\n${list('salt', 700, ' ')}`,
      steps: 'Stir.',
      notes: [
        ['ingredient', 0, 'warning', list('care', 800, ' ')],
        ['step', 0, 'warning', list('step', 90, '\n')],
        ['recipe', 0, 'warning', list('note', 90, '\n')],
      ],
    },
  ])
  const all = (await print({}, book)).map((p) => p.text).join(' ')
  for (const [name, n] of [
    ['salt', 700],
    ['care', 800],
    ['step', 90],
    ['note', 90],
  ])
    for (let i = 0; i < n; i++) expect(all.includes(`${name}${i}x`), `${name} ${i}`).toBe(true)
})

test('notes at the top print above the ingredients, the others at the end', async () => {
  const notes = [
    ['recipe', 0, 'tip', 'Freezes well.'],
    ['top', 0, 'story', 'From Grandpa.'],
    ['top', 0, 'warning', Array.from({ length: 900 }, (_, i) => `nut${i}x`).join(' ')],
    ['top', 0, 'tip', 'Start early.'],
  ]
  for (const style of ['kitchen-legible', 'editorial']) {
    const all = (await print({ style }, sampleBook([{ title: 'Loaf', ingredients: '1 egg', steps: 'Bake.', notes }])))
      .map((p) => p.text)
      .join(' ')
    const places = ['From Grandpa.', 'nut0x', 'nut899x', 'Start early.', '1 egg', 'Bake.', 'Freezes well.'].map((text) => all.indexOf(text))
    expect(places[0]).toBeGreaterThan(-1)
    expect(places).toEqual(places.toSorted((a, b) => a - b))
  }
})

test('a section name used twice keeps its place', async () => {
  const pages = await print({}, sampleBook([{ title: 'Pie', ingredients: 'Crust:\n1 cup flour\nFilling:\n3 apples\nCrust:\n1 egg white' }]))
  expect(pages[3].text).toMatch(/Crust.*flour.*Filling.*apples.*Crust.*egg white/)
})

test.each(['kitchen-legible', 'editorial'])('a scaled recipe prints on its own page: %s', async (style) => {
  const cake = () =>
    sampleBook([
      { title: 'Cake', category: 'Cakes', yield: '1 cake', ingredients: '3 eggs\n1/3 cup zest', steps: 'Mix 2 eggs with 1 cup water.' },
    ])
  const half = await print({ style, batch: 0.5, binding: 'bound' }, cake())
  expect(half).toHaveLength(1)
  expect(half[0].text).toMatch(
    /Cake.*Half batch\. Bold amounts in the method.*1 1⁄2 eggs.*Round up or down.*2 tbsp \+ 2 tsp zest.*Mix 1 egg with 1 cup water.*“1 cup water” is as first written/,
  )
  const whole = await print({ style, batch: 1 }, cake())
  expect(whole).toHaveLength(1)
  expect(whole[0].text).not.toContain('batch')
})

test.each(['kitchen-legible', 'editorial'])('a batch prints what changes in the oven, under the baking step: %s', async (style) => {
  const loaf = sampleBook([{ title: 'Loaf', ingredients: '1 lb chicken', steps: 'Mix.\nBake at 350 for 40 minutes.\nCool.' }])
  const [page, ...more] = await print({ style, batch: 2 }, loaf)
  expect(more).toHaveLength(0)
  expect(page.text).toMatch(
    /40 minutes\..*Baking this bigger batch.*Oven.*350°F, the same.*Pans.*Twice as many.*Time.*40 min.*One pan.*25°F.*Safe.*165°F.*Cool/is,
  )
  expect((await print({ style }, loaf)).map((p) => p.text).join()).not.toContain('Baking this')
})

test('swaps print under their line, and a linked recipe says where it is', async () => {
  const book = wholeBook(
    findLinks(
      [
        [
          'p',
          {
            title: 'Pancakes',
            category: 'Breakfast',
            ingredients: '2 cups buttermilk\nor 2 cups milk + 1 1/2 tbsp lemon juice\nor make Quick buttermilk\n1 egg\nor make Nothing',
          },
        ],
        ['b', { title: 'Quick buttermilk', category: 'Basics', ingredients: '1 cup milk' }],
      ].map(([key, typed]) => ({ key, book: makeRecipe(typed) })),
    ),
  )
  const [bound, binder] = [await print({}, book), await print({ binding: 'binder' }, book)]
  const of = (pages) => pages.find((p) => p.text.includes('490 g')).text
  expect(of(bound)).toMatch(/490 g buttermilk OR ?2 cups 488 g milk \+ 1 1⁄2 tbsp 23 g lemon juice MAKE IT ?Quick buttermilk, page (\d+)/)
  expect(bound[of(bound).match(/page (\d+)/)[1] - 1].text).toMatch(/BASICS ?Quick buttermilk/)
  expect(of(binder)).toMatch(/MAKE IT ?Quick buttermilk, in Basics/)
  expect(of(binder)).toMatch(/MAKE IT ?Nothing\s*(?!,)/)
  const some = await print({ binding: 'binder', only: { recipes: ['pancakes'], contents: [], measuring: [], index: [] } }, book)
  expect([some.length, some[0].text]).toEqual([1, of(binder)])
  const alone = await print(
    { binding: 'binder', batch: 0.1 },
    wholeBook([{ key: 'p', book: makeRecipe({ title: 'Pancakes', ingredients: '1 cup flour\nor 1/4 tsp baking soda' }) }]),
  )
  expect(alone[0].text).toMatch(/CHECK ?Too small/)
})

// Drawing them needs a browser, so only their places are checked, against the PDF.
test.each([
  ['binder', 'none', ['title', 'contents', 'recipe', 'index']],
  ['binder', 'name', ['title', 'contents', 'chapter', 'recipe', 'index']],
  ['binder', 'list', ['title', 'contents', 'chapter', 'recipe', 'index']],
  ['bound', 'list', ['title', 'contents', 'chapter', 'recipe', 'index']],
])('pages to look at before printing: %s, chapter pages %s', async (binding, sections, names) => {
  const options = { title: 'The Kitchen Binder', binding, sections }
  const { places } = await setPages(sampleBook(), options, false)
  // The quick ones are the same pages, but page numbers in lists need the whole book.
  const quick = await setPages(sampleBook(), options, true)
  const sure = names.filter((name) => binding === 'binder' || !['contents', 'chapter', 'index'].includes(name))
  expect(Object.keys(quick.places)).toEqual(sure)
  for (const name of sure.filter((name) => name !== 'index')) expect(quick.places[name]).toBe(places[name])
  expect(quick.whole.length).toBeLessThan((await setPages(sampleBook(), options, false)).whole.length)
  expect(Object.keys(places)).toEqual(names)
  const pages = await print(options)
  const says = {
    title: /^The Kitchen Binder/,
    contents: /^Contents/,
    chapter: /^Breads/,
    recipe: /Banana bread.*INGREDIENTS/i,
    index: /^Index by ingredient/,
  }
  for (const name of names) expect(pages[places[name] - 1].text.trim()).toMatch(says[name])
})

test('a quick page of a bound book says nothing about a page number that is not known yet', async () => {
  const book = wholeBook([
    { key: 'a', book: makeRecipe({ title: 'Apple pie', ingredients: '1 pie crust\nor make Crust', steps: 'Bake.' }) },
    { key: 'b', book: makeRecipe({ title: 'Crust', ingredients: '1 cup flour', steps: 'Mix.' }) },
  ])
  const linked = { ...book, ingredients: book.ingredients.map((row) => (row.swap === 'make' ? { ...row, to: book.recipes[1].id } : row)) }
  expect(linked.ingredients.some((row) => row.to)).toBe(true)
  const { places } = await setPages(linked, { binding: 'bound', sections: 'list' }, true)
  expect(Object.keys(places)).toEqual(['title', 'recipe'])
  const [alone] = await print({ binding: 'bound', only: { recipes: [book.recipes[0].id], contents: [], measuring: [], index: [] } }, linked)
  expect(alone.text).toContain('Crust')
  expect(alone.text).not.toContain('page')
})

test('°C and centimeters are printed without the signs around them', async () => {
  const book = sampleBook([{ title: 'Cake', ingredients: '1/2 cup butter, cut into 1/2-inch cubes', steps: 'Bake at 350 in a 9x13 pan.' }])
  for (const style of ['kitchen-legible', 'editorial']) {
    const text = (await print({ style, units: { food: 'both', drink: 'both', oven: 'both' } }, book)).map((page) => page.text).join(' ')
    expect(text).toContain('Bake at 350°F / 175°C in a 9x13 / 23 × 33 cm pan.')
    expect(text).not.toMatch(/[\ue000\ue001]/)
  }
})

test('lines to write on fill the rest of a page and never add one', async () => {
  const steps = (n) => Array.from({ length: n }, (_, i) => `Stir the pot for the ${i}th time.`).join('\n')
  const book = sampleBook(
    Array.from({ length: 24 }, (_, i) => ({ title: `Soup ${i + 10}`, ingredients: '1 cup water', steps: steps(i + 12) })),
  )
  const [plain, lined] = [await print({ binding: 'binder' }, book), await print({ binding: 'binder', lines: true }, book)]
  expect(lined).toHaveLength(plain.length)
  const has = (page) => page.text.includes('YOUR OWN NOTES')
  expect(plain.some(has)).toBe(false)
  const soups = lined.filter((p) => p.text.includes('Stir the pot'))
  expect(has(soups[0])).toBe(true)
  expect(soups.some((p) => !has(p))).toBe(true) // the full ones
})
