// Purpose: makes the PDF and the sample page, in the browser, with Typst (the
// typesetting tool).
//
// Rules and pitfalls:
// - Import this file with `await import()` when someone asks for a PDF. It
//   fetches Typst, about 28 MB (11 MB compressed), on first use.
// - Files are downloaded here and not by Typst, which remembers a failed
//   download until the page is reloaded.
// - Only the chosen style's fonts are loaded. IBM Plex Sans comes along in every
//   style, for signs the book fonts lack, such as the ″ in "9″ pan".
// - Typst reads .ttf files, not .woff2. Fonts in src/book/fonts are unchanged
//   copies from Google Fonts, under the licences beside them.
// - Styles are in style.js, and fonts that people add in own-fonts.js.
// - Everything asked of Typst waits in one line: a page being made reads
//   /book.json, which the next one replaces.
// - The script Typst puts in its pictures is left out: it is not valid inside an
//   image, which then stays blank.
// - The sample page is a picture (SVG) of the same pages the PDF would have.
import { CompileFormatEnum, createTypstCompiler, createTypstFontBuilder } from '@myriaddreamin/typst.ts/compiler'
import { loadFonts } from '@myriaddreamin/typst.ts/options.init'
import { createTypstRenderer } from '@myriaddreamin/typst.ts/renderer'
import painter from '@myriaddreamin/typst-ts-renderer/pkg/typst_ts_renderer_bg.wasm?url'
import template from './book.typ?raw'
import { FontProblem, readFont } from './own-fonts.js'
import { bookPages } from './pages.js'
import { settingsOf } from './style.js'
import { download, downloadTypst, keeperReady } from './typesetter.js'

const fonts = import.meta.glob('./fonts/*.ttf', { query: '?url', import: 'default', eager: true })
const compilers = {} // by the fonts they hold
let watching // whoever asked last is told how far the download is

async function fontFile(name) {
  const url = fonts[`./fonts/${name}.ttf`]
  if (url) return download(url)
  const own = await readFont(name)
  if (!own) throw new FontProblem('The font of this style is not on this device. Change the style and add the font file again.')
  return own
}

let typst
function getTypst() {
  typst ??= keeperReady().then(() => downloadTypst((share) => watching?.(share)))
  typst.catch(() => (typst = undefined))
  return typst
}

async function start(files) {
  const [wasm, ...fontFiles] = await Promise.all([getTypst(), ...files.map(fontFile)])
  const compiler = createTypstCompiler()
  await compiler.init({
    getModule: () => ({ module_or_path: wasm }),
    beforeBuild: [loadFonts(fontFiles, { assets: false })],
  })
  compiler.addSource('/book.typ', template)
  return compiler
}

let line = Promise.resolve()
function inTurn(work) {
  const done = line.then(work)
  line = done.catch(() => {})
  return done
}

async function typeset(book, options, onProgress, format) {
  const pages = bookPages(book, options)
  const style = settingsOf(pages.settings.style)
  const key = style.files.join()
  watching = onProgress
  compilers[key] ??= start(style.files)
  compilers[key].catch(() => delete compilers[key])
  const compiler = await compilers[key]
  onProgress?.(1) // Someone else may have been told about the download.
  const { result, diagnostics } = await inTurn(() => {
    compiler.mapShadow('/book.json', new TextEncoder().encode(JSON.stringify({ ...pages, style })))
    return compiler.compile({ mainFilePath: '/book.typ', format, diagnostics: 'full' })
  })
  if (!result) throw new Error(`The PDF could not be made: ${diagnostics?.map((d) => d.message).join('; ')}`)
  return result
}

/**
 * Returns the PDF as bytes. `options` are in pages.js. `onProgress` gets the
 * share of Typst that is downloaded, from 0 to 1.
 */
export const makePdf = (book, options, onProgress) => typeset(book, options, onProgress, CompileFormatEnum.pdf)

let renderer
async function startRenderer() {
  const module = await download(painter)
  const made = createTypstRenderer()
  await made.init({ getModule: () => ({ module_or_path: module }) })
  return made
}

/** Returns the pages under each other as one SVG picture, for a book of a page or two. */
export async function makePicture(book, options, onProgress) {
  const pages = await typeset(book, options, onProgress, CompileFormatEnum.vector)
  renderer ??= startRenderer()
  renderer.catch(() => (renderer = undefined))
  return (await renderer).renderSvg({ artifactContent: pages, format: 'vector', data_selection: { body: true, defs: true, css: true, js: false } })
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
