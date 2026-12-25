// Purpose: makes the PDF, in the browser, with Typst (the typesetting tool).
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
// - A style is one file in src/book/styles. Sizes are in points.
import { CompileFormatEnum, createTypstCompiler } from '@myriaddreamin/typst.ts/compiler'
import { loadFonts } from '@myriaddreamin/typst.ts/options.init'
import template from './book.typ?raw'
import { bookPages } from './pages.js'
import editorial from './styles/editorial.json'
import kitchenLegible from './styles/kitchen-legible.json'
import { download, downloadTypst, keeperReady } from './typesetter.js'

const styles = { 'kitchen-legible': kitchenLegible, editorial }
const fonts = import.meta.glob('./fonts/*.ttf', { query: '?url', import: 'default', eager: true })
const compilers = {}
let watching // whoever asked last is told how far the download is

async function start(style, onProgress) {
  await keeperReady()
  const urls = styles[style].files.map((name) => fonts[`./fonts/${name}.ttf`])
  const [typst, ...fontFiles] = await Promise.all([downloadTypst(onProgress), ...urls.map((url) => download(url))])
  const compiler = createTypstCompiler()
  await compiler.init({
    getModule: () => ({ module_or_path: typst }),
    beforeBuild: [loadFonts(fontFiles, { assets: false })],
  })
  compiler.addSource('/book.typ', template)
  return compiler
}

/**
 * Returns the PDF as bytes. `options` are in pages.js. `onProgress` gets the
 * share of Typst that is downloaded, from 0 to 1.
 */
export async function makePdf(book, options, onProgress) {
  const pages = bookPages(book, options)
  const { style } = pages.settings
  watching = onProgress
  compilers[style] ??= start(style, (share) => watching?.(share))
  compilers[style].catch(() => delete compilers[style])
  const compiler = await compilers[style]
  compiler.mapShadow('/book.json', new TextEncoder().encode(JSON.stringify({ ...pages, style: styles[style] })))
  const { result, diagnostics } = await compiler.compile({ mainFilePath: '/book.typ', format: CompileFormatEnum.pdf, diagnostics: 'full' })
  if (!result) throw new Error(`The PDF could not be made: ${diagnostics?.map((d) => d.message).join('; ')}`)
  return result
}
