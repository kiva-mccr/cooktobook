// Purpose: builds the site for real and checks what visitors would receive.
//
// Rules and pitfalls:
// - Builds into a temporary folder so a test never touches dist/.
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { JSDOM } from 'jsdom'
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
  expect(html).toContain('<title>Crumbmark</title>')
  expect(html).toMatch(/<script type="module"[^>]* src="\.\/assets\//)
})

test('a page whose app cannot load or run says so, and one that runs stays as it is', () => {
  const page = () => new JSDOM(html, { runScripts: 'dangerously', url: 'https://example.com/' }).window
  const app = (window) => window.document.getElementById('app')
  const lost = page()
  lost.document.querySelector('script[type=module]').dispatchEvent(new lost.Event('error'))
  expect(app(lost).textContent).toMatch(/could not start.*reload the page/)
  const blocked = page()
  const other = blocked.document.body.appendChild(blocked.document.createElement('script'))
  other.src = 'https://static.cloudflareinsights.com/beacon.min.js'
  other.dispatchEvent(new blocked.Event('error'))
  expect(app(blocked).textContent).toBe('')
  const tooOld = page()
  tooOld.dispatchEvent(new tooOld.ErrorEvent('error', { message: 'SyntaxError' }))
  expect(app(tooOld).textContent).toMatch(/update this browser/)
  const running = page()
  app(running).innerHTML = '<h1>Our recipes</h1>'
  running.dispatchEvent(new running.ErrorEvent('error', { message: 'something small' }))
  expect(app(running).textContent).toBe('Our recipes')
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
    scope: './',
    start_url: './',
    name: 'Crumbmark',
    short_name: 'Crumbmark',
  })
})

test('every icon that the page and the home screen ask for is there', async () => {
  const { icons } = JSON.parse(await readFile(join(outDir, 'manifest.webmanifest'), 'utf8'))
  const linked = [...html.matchAll(/<link rel="[a-z-]*icon" href="\.\/([^"]+)"/g)].map((m) => m[1])
  expect(linked).toHaveLength(2)
  for (const file of [...linked, ...icons.map((i) => i.src), 'icon.svg']) expect(existsSync(join(outDir, file))).toBe(true)
})

test('the stylesheet is found from any address', () => {
  const href = html.match(/<link rel="stylesheet"[^>]*href="([^"]+)"/)?.[1]
  expect(href).toMatch(/^\.\/assets\//)
  expect(existsSync(join(outDir, href))).toBe(true)
})

test('the large files for the book are kept from first use, not fetched at once', async () => {
  const worker = await readFile(join(outDir, 'sw.js'), 'utf8')
  expect(worker).not.toMatch(/url:\s*"[^"]*\.(?:wasm|ttf|webp)"/)
  expect(worker).toContain('typst')
  expect(worker).toContain('clientsClaim')
})

test('no file is too large for Cloudflare', async () => {
  const files = (await readdir(outDir, { recursive: true, withFileTypes: true })).filter((f) => f.isFile())
  for (const { parentPath, name } of files) expect((await stat(join(parentPath, name))).size, name).toBeLessThan(25 * 1024 * 1024)
})

test('the security headers let the page run its own small script, and nothing else inside the page', async () => {
  const headers = await readFile(join(outDir, '_headers'), 'utf8')
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, code]) => createHash('sha256').update(code).digest('base64'))
  expect(headers.match(/'sha256-[^']+'/g)).toEqual(scripts.map((hash) => `'sha256-${hash}'`))
  expect(headers).not.toContain("'unsafe-inline'")
  // Typst and the photo reader make code while they run. Only in their workers may they.
  expect(headers.split("'unsafe-eval'")).toHaveLength(2)
  const files = (await readdir(join(outDir, 'assets'))).filter((name) => /worker/.test(name))
  expect(files.length).toBeGreaterThan(1)
  for (const name of files) expect(name).toMatch(/^worker-/) // as in the headers
  for (const line of headers.split('\n')) expect(line.length).toBeLessThan(2000) // Cloudflare's limit
})

test('an update keeps the scripts of the version before, for a page that is still open', async () => {
  const kept = {
    'workbox-precache-v2-x': { 'https://a.b/assets/lib-1.js': 'old', 'https://a.b/index.html': 'page' },
    'last version': { older: 1 },
  }
  const caches = {
    keys: async () => Object.keys(kept),
    delete: async (name) => delete kept[name],
    open: async (name) => (
      (kept[name] ??= {}),
      {
        keys: async () => Object.keys(kept[name]).map((url) => ({ url })),
        match: async ({ url }) => kept[name][url],
        put: async ({ url }, file) => (kept[name][url] = file),
      }
    ),
  }
  const waits = []
  const self = { addEventListener: (name, work) => name === 'install' && work({ waitUntil: (done) => waits.push(done) }) }
  runInNewContext(await readFile(join(outDir, 'last-version.js'), 'utf8'), { self, caches, URL })
  await Promise.all(waits)
  expect(kept['last version']).toEqual({ 'https://a.b/assets/lib-1.js': 'old' })
  const worker = await readFile(join(outDir, 'sw.js'), 'utf8')
  expect(worker).toMatch(/importScripts\("last-version\.js"\)/)
  expect(worker).toMatch(/cacheName"?: ?"last version"/)
})
