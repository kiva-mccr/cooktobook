// Purpose: makes the sample pages shown beside the book settings, with the real
// book. Run `npm run previews` after changing the book's design.
//
// Rules and pitfalls:
// - One file for each style, paper and binding, with eight pages under each
//   other: page n has the story note if n & 1, the tip if n & 2, the warning if
//   n & 4. src/app/book.jsx counts the same way.
// - The picture in the readme is the last of those pages in both styles.
import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const folder = 'src/app/previews'

/** Changes when something the pictures depend on changes. */
export async function designHash() {
  const styles = (await readdir('src/book/styles')).sort().map((name) => `src/book/styles/${name}`)
  const hash = createHash('sha256')
  for (const file of ['src/book/book.typ', 'src/book/pages.js', ...styles]) hash.update(await readFile(file))
  return hash.digest('hex')
}

async function makeAll() {
  const { createServer } = await import('vite')
  const { createCanvas } = await import('@napi-rs/canvas')
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const vite = await createServer({ base: '/', server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true }, logLevel: 'error' })
  // There is no web server here, so files are read from disk.
  globalThis.fetch = async (url) => new Response(await readFile(url.startsWith('/@fs') ? url.replace('/@fs', '') : `.${url}`))
  const { makePdf } = await vite.ssrLoadModule('/src/book/pdf.js')
  const { sampleBook } = await vite.ssrLoadModule('/test/data/sample-book.js')
  const front = createCanvas(1920, 1000)
  const paint = front.getContext('2d')
  paint.fillStyle = '#dfe5de'
  paint.fillRect(0, 0, 1920, 1000)
  for (const style of ['kitchen-legible', 'editorial']) for (const paper of ['us-letter', 'a4']) for (const binding of ['binder', 'bound']) {
    let canvas
    for (let n = 0; n < 8; n++) {
      const notes = ['story', 'tip', 'warning'].filter((_, i) => n & (2 ** i))
      const doc = await getDocument({ data: await makePdf(sampleBook(), { style, paper, binding, notes }), verbosity: 0 }).promise
      const page = await doc.getPage(binding === 'binder' ? 6 : 4) // the first recipe
      const width = 880
      const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width })
      const height = Math.round(viewport.height)
      canvas ??= createCanvas(width, height * 8)
      const one = createCanvas(width, height)
      await page.render({ canvas: one, canvasContext: one.getContext('2d'), viewport }).promise
      canvas.getContext('2d').drawImage(one, 0, n * height)
      if (n === 7 && paper === 'us-letter' && binding === 'bound') paint.drawImage(one, style === 'editorial' ? 980 : 60, 50)
      await doc.loadingTask.destroy()
    }
    await writeFile(`${folder}/${style}-${paper}-${binding}.webp`, await canvas.encode('webp', 80))
  }
  await mkdir('docs', { recursive: true })
  await writeFile('docs/pages.webp', await front.encode('webp', 80))
  await writeFile(`${folder}/design.txt`, `${await designHash()}\n`)
  await vite.close()
  process.exit(0)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await makeAll()
