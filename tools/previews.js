// Notes: previews.js.md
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
  const vite = await createServer({
    base: '/',
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
    logLevel: 'error',
  })
  // There is no web server here, so files are read from disk.
  globalThis.fetch = async (url) => new Response(await readFile(url.startsWith('/@fs') ? url.replace('/@fs', '') : `.${url}`))
  const { makePdf } = await vite.ssrLoadModule('/src/book/pdf.js')
  const { sampleBook } = await vite.ssrLoadModule('/test/data/sample-book.js')
  const front = createCanvas(1920, 1000)
  const paint = front.getContext('2d')
  paint.fillStyle = '#dfe5de'
  paint.fillRect(0, 0, 1920, 1000)
  for (const style of ['kitchen-legible', 'editorial'])
    for (const paper of ['us-letter', 'a4'])
      for (const binding of ['binder', 'bound']) {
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
  // The page on the first screen.
  const { exampleBook } = await vite.ssrLoadModule('/src/book/sample.js')
  const doc = await getDocument({
    data: await makePdf(exampleBook(), { only: { recipes: ['banana-bread'], contents: [], measuring: [], index: [] } }),
    verbosity: 0,
  }).promise
  const page = await doc.getPage(1)
  const viewport = page.getViewport({ scale: 640 / page.getViewport({ scale: 1 }).width })
  const canvas = createCanvas(640, Math.round(viewport.height))
  await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise
  await writeFile('src/app/first-page.webp', await canvas.encode('webp', 80))
  await mkdir('docs', { recursive: true })
  await writeFile('docs/pages.webp', await front.encode('webp', 80))
  await writeFile(`${folder}/design.txt`, `${await designHash()}\n`)
  await vite.close()
  process.exit(0)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await makeAll()
