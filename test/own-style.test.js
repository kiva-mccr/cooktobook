// Purpose: prints books in styles that people made, for real, and reads them back.
//
// Rules and pitfalls:
// - Tests have no web server, so `fetch` reads the file from disk here.
import 'fake-indexeddb/auto'
import { readFile } from 'node:fs/promises'
import { JSDOM } from 'jsdom'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { beforeAll, expect, test, vi } from 'vitest'
import * as v from 'valibot'
import { addFont, keepFonts, readFont } from '../src/book/own-fonts.js'
import { familyOf, makePdf, makePicture } from '../src/book/pdf.js'
import { bookOf, sampleRecipe } from '../src/book/sample.js'
import { choicesOf, OwnStyle, readable, settingsOf, Style } from '../src/book/style.js'

beforeAll(() => {
  vi.stubGlobal(
    'fetch',
    async (url) =>
      new Response(await readFile(url.startsWith('/src/') || url.startsWith('/node_modules/') ? `.${url}` : url.replace('/@fs', ''))),
  )
})

const own = (parts) => ({
  id: 'a',
  name: 'Mine',
  changed: '2026-01-01T00:00:00.000Z',
  ...choicesOf['kitchen-legible'],
  units: { food: 'both', drink: 'both' },
  ...parts,
})
const options = (style) => ({ style, binding: 'binder', batch: 1 })
const fontFile = async (name) => new Uint8Array(await readFile(`src/book/fonts/${name}.ttf`))
async function read(pdf) {
  const doc = await getDocument({ data: pdf.slice(), verbosity: 0, fontExtraProperties: true }).promise
  const page = await doc.getPage(1)
  const { items } = await page.getTextContent()
  await page.getOperatorList() // loads the fonts
  const title = items.find((i) => i.str.includes('Banana'))
  return {
    text: items.map((i) => i.str).join(' '),
    title: page.commonObjs.get(title.fontName).name,
    step: page.commonObjs.get(items.find((i) => i.str.includes('Whisk the melted')).fontName).name,
    left: title.transform[4],
  }
}

test('every lettering, size and layout prints', async () => {
  const book = bookOf([sampleRecipe])
  const names = {
    clear: 'Atkinson',
    classic: 'Newsreader',
    sturdy: 'SourceSerif',
    old: 'EBGaramond',
    warm: 'Fraunces',
    typed: 'CourierPrime',
  }
  for (const [letters, name] of Object.entries(names))
    for (const size of ['small', 'large']) {
      const page = await read(
        await makePdf(
          book,
          options(
            own({ letters, size, title: size === 'small' ? 'left' : 'centered', steps: 'plain', weights: 'brackets', color: '#9b2d1f' }),
          ),
        ),
      )
      expect(page.title).toContain(name)
      expect(page.step).toContain(name)
      expect(page.text).toMatch(/\(113\s+g\)/)
      expect(page.left > 100).toBe(size === 'large')
    }
})

test('a font of your own prints the titles, or everything', async () => {
  const files = [await fontFile('CourierPrime-400'), await fontFile('CourierPrime-700')]
  const font = { name: 'courier', family: await familyOf(files), files: await Promise.all(files.map(addFont)) }
  const book = bookOf([sampleRecipe])
  const print = async (where) => read(await makePdf(book, options(own({ font: { ...font, for: where } }))))
  expect(await print('titles')).toMatchObject({ title: expect.stringContaining('CourierPrime'), step: expect.stringContaining('Atkinson') })
  expect(await print('all')).toMatchObject({
    title: expect.stringContaining('CourierPrime'),
    step: expect.stringContaining('CourierPrime'),
  })
  await keepFonts([font.files[0]])
  expect(await readFont(font.files[0])).toEqual(files[0])
  expect(await readFont(font.files[1])).toBe(undefined)
})

test('a font that is missing, broken or mixed is explained', async () => {
  const font = { name: 'x', family: 'X', files: ['0'.repeat(64)], for: 'all' }
  await expect(makePdf(bookOf([sampleRecipe]), options(own({ font })))).rejects.toThrow('not on this device')
  await expect(familyOf([new Uint8Array(500)])).rejects.toThrow('.ttf or .otf')
  await expect(familyOf([await fontFile('IBMPlexSans-400')])).rejects.toThrow('already uses')
  await expect(familyOf([await fontFile('CourierPrime-400'), await fontFile('Figtree-400')])).rejects.toThrow('different fonts')
})

test('the sample page is a picture in the chosen color', async () => {
  const book = bookOf([sampleRecipe])
  const picture = await makePicture(book, options(own({ color: '#1f3a68' })))
  expect(new JSDOM(picture, { contentType: 'image/svg+xml' }).window.document.documentElement.tagName).toBe('svg') // throws if it is not valid
  expect(picture).not.toContain('<script')
  expect(picture).toContain('#1f3a68')
  expect(await makePicture(book, options('kitchen-legible'))).not.toContain('#1f3a68')
})

test('pages asked for at the same time do not mix', async () => {
  const [bread, soup] = await Promise.all(
    ['Bread', 'Soup'].map((title) =>
      makePdf(
        bookOf([{ title: `Banana ${title}`, ingredients: '1 cup flour', steps: 'Whisk the melted butter.' }]),
        options('kitchen-legible'),
      ),
    ),
  )
  expect((await read(bread)).text).toContain('Banana Bread')
  expect((await read(soup)).text).toContain('Banana Soup')
})

test('a pale color gets dark enough to read, and a dark one stays', () => {
  expect(readable('#9B2D1F')).toBe('#9b2d1f')
  const dark = readable('#ffff00')
  expect(dark).toMatch(/^#[0-9a-f]{6}$/)
  expect(parseInt(dark.slice(1, 3), 16)).toBeLessThan(140)
})

test('an added font takes the place of ours with the same name', () => {
  const font = { name: 'x', family: 'Source Serif 4', files: ['0'.repeat(64)], for: 'titles' }
  const { files } = settingsOf(own({ letters: 'sturdy', font }))
  expect(files.filter((name) => name.startsWith('SourceSerif4'))).toEqual([])
  expect(files).toContain('SourceSans3-400')
  expect(files).toContain('0'.repeat(64))
})

test('the choices closest to a ready style give the same settings', () => {
  for (const name of ['kitchen-legible', 'editorial']) expect(settingsOf(own(choicesOf[name]))).toEqual(settingsOf(name))
  expect(v.is(Style, 'kitchen-legible')).toBe(true)
  expect(v.is(Style, 'comic')).toBe(false)
  expect(v.is(OwnStyle, own({ color: 'red' }))).toBe(false)
})
