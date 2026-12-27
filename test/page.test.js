// Purpose: builds the site for real and checks what visitors would receive.
//
// Rules and pitfalls:
// - Builds into a temporary folder so a test never touches dist/.
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { build } from 'vite'

let outDir
let html

beforeAll(async () => {
  outDir = await mkdtemp(join(tmpdir(), 'cooktobook-'))
  await build({ logLevel: 'silent', build: { outDir, emptyOutDir: true } })
  html = await readFile(join(outDir, 'index.html'), 'utf8')
})

afterAll(() => rm(outDir, { recursive: true, force: true }))

test('the page says what it is and starts the app', () => {
  expect(html).toContain('<title>CookToBook</title>')
  expect(html).toMatch(/<script type="module"[^>]* src="\/cooktobook\/assets\//)
})

// The build rewrites the colours for older browsers, which once broke the switch.
test('the light and dark switch still works after the build', async () => {
  const css = await readFile(join(outDir, html.match(/assets\/[^"]+\.css/)[0]), 'utf8')
  const rule = (at) => css.match(new RegExp(`${at}\\{([^}]*)\\}`))[1]
  for (const look of ['light', 'dark']) expect(rule(`:root\\[data-look="?${look}"?\\]`)).toContain(`color-scheme:${look}`)
  const rewritten = css.match(/--lightningcss-light/)
  if (rewritten) expect(rule(':root\\[data-look="?dark"?\\]')).toMatch(/--lightningcss-light: ?;/)
})

test('the app is kept for offline use, with its fonts', async () => {
  const worker = await readFile(join(outDir, 'sw.js'), 'utf8')
  for (const part of ['index.html', '.js', '.css', 'bitter-latin-600-normal', 'source-sans-3-latin-400-normal'])
    expect(worker).toContain(part)
  expect(JSON.parse(await readFile(join(outDir, 'manifest.webmanifest'), 'utf8'))).toMatchObject({
    scope: '/cooktobook/',
    start_url: '/cooktobook/',
  })
})

test('the stylesheet is served from the GitHub Pages path', () => {
  const href = html.match(/<link rel="stylesheet"[^>]*href="([^"]+)"/)?.[1]
  expect(href).toMatch(/^\/cooktobook\/assets\//)
  expect(existsSync(join(outDir, href.replace('/cooktobook/', '')))).toBe(true)
})

test('the large files for the book are kept from first use, not fetched at once', async () => {
  const worker = await readFile(join(outDir, 'sw.js'), 'utf8')
  expect(worker).not.toMatch(/url:\s*"[^"]*\.(?:wasm|ttf|webp)"/)
  expect(worker).toContain('typst')
  expect(worker).toContain('clientsClaim')
})
