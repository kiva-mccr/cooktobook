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

test('the page shows the name and what the app does', () => {
  expect(html).toContain('<h1>CookToBook</h1>')
  expect(html).toContain('typeset recipe book')
})

test('the stylesheet is served from the GitHub Pages path', () => {
  const href = html.match(/<link rel="stylesheet"[^>]*href="([^"]+)"/)?.[1]
  expect(href).toMatch(/^\/cooktobook\/assets\//)
  expect(existsSync(join(outDir, href.replace('/cooktobook/', '')))).toBe(true)
})
