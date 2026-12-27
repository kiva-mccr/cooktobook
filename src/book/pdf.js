// Notes: pdf.js.md
import { CompileFormatEnum, createTypstCompiler, createTypstFontBuilder } from '@myriaddreamin/typst.ts/compiler'
import { loadFonts } from '@myriaddreamin/typst.ts/options.init'
import { createTypstRenderer } from '@myriaddreamin/typst.ts/renderer'
import painter from '@myriaddreamin/typst-ts-renderer/pkg/typst_ts_renderer_bg.wasm?url'
import { woffDecode } from 'woff-lib/woff/decode'
import template from './book.typ?raw'
import { hasEmoji, hasRightToLeft, lettersFor } from './letters.js'
import { FontProblem, readFont } from './own-fonts.js'
import { bookPages } from './pages.js'
import { settingsOf } from './style.js'
import { download, downloadTypst } from './typesetter.js'

const fonts = import.meta.glob('./fonts/*.ttf', { query: '?url', import: 'default', eager: true })
const compilers = {} // by the fonts they hold
let watching // whoever asked last is told how far the download is

async function fontFile(name) {
  const url = fonts[`./fonts/${name}.ttf`]
  if (url) return download(url)
  const own = await readFont(name)
  if (!own)
    throw new FontProblem(
      'The font of this style is not on this device. Sync on the device that has it, then here, or change the style and add the font file again.',
    )
  return own
}

let typst
function getTypst() {
  typst ??= downloadTypst((share) => watching?.(share))
  typst.catch(() => (typst = undefined))
  return typst
}

let memory
/** How many bytes Typst holds. It never gives any back. */
export const memoryUsed = () => memory?.buffer.byteLength ?? 0

const unpacked = async (url) => woffDecode(await download(url))

async function start(files, pieces) {
  const engine = import('@myriaddreamin/typst-ts-web-compiler')
  const [wasm, ...fontFiles] = await Promise.all([getTypst(), ...files.map(fontFile), ...pieces.map(unpacked)])
  const compiler = createTypstCompiler()
  await compiler.init({
    getWrapper: () => engine,
    getModule: () => ({ module_or_path: wasm }),
    beforeBuild: [loadFonts(fontFiles, { assets: false })],
  })
  memory = (await (await engine).default()).memory
  compiler.addSource('/book.typ', template)
  return compiler
}

let line = Promise.resolve()
function inTurn(work) {
  const done = line.then(work)
  line = done.catch(() => {})
  return done
}

async function typeset(book, options, onProgress, make, trim = (pages) => pages) {
  const pages = trim(bookPages(book, options))
  const style = settingsOf(pages.settings.style)
  const { style: _, ...settings } = pages.settings // its name is not printed
  // Korean can also be stored in loose parts, which the fonts do not have.
  const text = JSON.stringify({ ...pages, settings }).normalize('NFC')
  const { names, pieces } = await lettersFor(text)
  const files = [...style.files, ...names]
  const key = [...files, ...pieces].join()
  watching = onProgress
  compilers[key] ??= start(files, pieces)
  compilers[key].catch(() => delete compilers[key])
  const compiler = await compilers[key]
  onProgress?.(1) // Someone else may have been told about the download.
  return inTurn(() => {
    compiler.mapShadow(
      '/book.json',
      new TextEncoder().encode(JSON.stringify({ ...JSON.parse(text), style, emoji: hasEmoji(text), rightToLeft: hasRightToLeft(text) })),
    )
    return make(compiler, pages)
  })
}
function checked({ result, diagnostics }) {
  if (!result) throw new Error(`The PDF could not be made: ${diagnostics?.map((d) => d.message).join('; ')}`)
  return result
}
const as = (format) => async (compiler) => checked(await compiler.compile({ mainFilePath: '/book.typ', format, diagnostics: 'full' }))

/**
 * Returns the PDF as bytes. `options` are in pages.js. `onProgress` gets the
 * share of Typst that is downloaded, from 0 to 1.
 */
export const makePdf = (book, options, onProgress) => typeset(book, options, onProgress, as(CompileFormatEnum.pdf))

const sharpness = 1.6 // pixels per point: about 980 across a page
let renderer
async function startRenderer() {
  const module = await download(painter)
  const made = createTypstRenderer()
  await made.init({ getModule: () => ({ module_or_path: module }) })
  return made
}

function getRenderer() {
  renderer ??= startRenderer()
  renderer.catch(() => (renderer = undefined))
  return renderer
}

/** Returns the pages under each other as one SVG picture, for a book of a page or two. */
export async function makePicture(book, options, onProgress) {
  const pages = await typeset(book, options, onProgress, as(CompileFormatEnum.vector))
  return (await getRenderer()).renderSvg({
    artifactContent: pages,
    format: 'vector',
    data_selection: { body: true, defs: true, css: true, js: false },
  })
}

/** Which pages to show, from the marks in book.typ: { name: page number }. */
function shown(marks, { contents, measuring, chapters }) {
  const recipe = marks.findIndex((mark) => mark.value !== null)
  return {
    title: 1,
    ...(contents.length && { contents: marks[measuring.length ? 1 : 0].page }),
    ...(chapters[0].opener && { chapter: marks[recipe - 1].page }),
    recipe: marks[recipe].page,
    index: marks.at(-1).page,
  }
}

/** Only the first recipe is typeset, and the lists still name them all. */
function onlyFirst(pages) {
  const [first] = pages.chapters.flatMap((chapter) => chapter.recipes)
  const chapters = pages.chapters.map((chapter) => ({ ...chapter, recipes: chapter.recipes.map((r) => ({ ...r, print: r === first })) }))
  return { ...pages, chapters }
}

/**
 * Returns the book in Typst's own format, and where its `places` are: { name: page number }.
 * `quick` typesets only the first recipe, and leaves out the pages that need the page numbers of the others.
 */
export const setPages = (book, options, quick, onProgress) => {
  const make = (compiler, pages) =>
    compiler.runWithWorld({ mainFilePath: '/book.typ' }, async (world) => {
      const whole = checked(await world.vector({ diagnostics: 'full' }))
      const [marks] = await world.query({ selector: '<places>', field: 'value' })
      const { contents, index, ...places } = shown(marks, pages)
      const numbered = quick && pages.settings.binding === 'bound'
      return { whole, places: numbered ? places : shown(marks, pages) }
    })
  return typeset(book, options, onProgress, make, quick ? onlyFirst : undefined)
}

/** Returns pictures of a few pages of a book, in order: [{ name, picture }]. `quick` is explained at setPages. */
export async function makePages(book, options, quick, onProgress) {
  const { whole, places } = await setPages(book, options, quick, onProgress)
  return (await getRenderer()).runWithSession({ format: 'vector', artifactContent: whole }, async (session) => {
    const sizes = session.retrievePagesInfo()
    const pictures = []
    for (const [name, page] of Object.entries(places)) {
      const { width, height } = sizes[page - 1]
      const canvas = new OffscreenCanvas(Math.round(width * sharpness), Math.round(height * sharpness))
      await session.renderCanvas({
        canvas: canvas.getContext('2d'),
        pageOffset: page - 1,
        pixelPerPt: sharpness,
        backgroundColor: '#ffffff',
      }) // or it is black
      pictures.push({ name, picture: await canvas.convertToBlob() })
    }
    return pictures
  })
}

/** What Typst calls the font in these files, which must all be of one font. */
export async function familyOf(files, onProgress) {
  watching = onProgress
  const wasm = await getTypst()
  const builder = createTypstFontBuilder()
  await builder.init({ getModule: () => ({ module_or_path: wasm }) })
  const families = new Set()
  for (const file of files) {
    const { info } = await builder.getFontInfo(file)
    if (!info.length) throw new FontProblem('This is not a font file the book can use. Choose a .ttf or .otf file.')
    families.add(info[0].family)
  }
  if (families.size > 1) throw new FontProblem(`These are different fonts: ${[...families].join(', ')}. Add the files of one font.`)
  if (families.has('IBM Plex Sans')) throw new FontProblem('Every book already uses IBM Plex Sans for some signs, so it cannot be added.')
  return [...families][0]
}
