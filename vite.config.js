// Purpose: build settings for the site, and what is kept for offline use.
//
// Rules and pitfalls:
// - `base` must match the repository name, because GitHub Pages serves the site
//   from /cooktobook/. If it is wrong, the page loads without its styles.
// - A new version is fetched in the background and shown the next time the app
//   is opened. It never reloads the page, because someone may be typing.
// - PaddleOCR.js does its work in a worker file that holds OpenCV and the rest.
//   Its other file imports them again for use without a worker, which is 8 MB
//   for nothing. Here those imports are left empty.
// - What only the book, other alphabets or a photo need is large, so it is kept from its first use on.
import { readFileSync, statSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { makeWorker } from './reader-worker.js'

const jsx = { runtime: 'automatic', importSource: 'preact' }
const typst = 'node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm'
const worker = makeWorker()
// The library's own worker file is not used, see reader-worker.js.
const leaveOut = {
  name: 'leave-out',
  generateBundle(_, files) {
    for (const name of Object.keys(files)) if (/worker-entry-(?!sure)/.test(name)) delete files[name]
  },
}
// The parts of the photo reader: their size, and how much of the download they are.
const readerFiles = ['public/reader/det.tar', 'public/reader/rec.tar', 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm', worker].map((name) => {
  const file = readFileSync(new URL(name, import.meta.url))
  return { bytes: file.length, weight: gzipSync(file, { level: 1 }).length }
})
const keep = (cacheName, urlPattern, maxEntries) => ({ urlPattern, handler: 'CacheFirst', options: { cacheName, expiration: { maxEntries }, cacheableResponse: { statuses: [200] } } })

export default defineConfig({
  base: '/cooktobook/',
  define: { __READER_FILES__: JSON.stringify(readerFiles), __TYPST_BYTES__: statSync(new URL(typst, import.meta.url)).size },
  worker: { format: 'es' }, // it is in several files
  oxc: { jsx },
  resolve: { alias: [{ find: /^(?:@techstark\/opencv-js|clipper-lib|onnxruntime-web)$/, replacement: fileURLToPath(new URL('src/app/nothing.js', import.meta.url)) }] },
  optimizeDeps: { exclude: ['@paddleocr/paddleocr-js'], include: ['@paddleocr/paddleocr-js > js-yaml'], rolldownOptions: { transform: { jsx } } },
  plugins: [
    leaveOut,
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      manifest: {
        name: 'CookToBook',
        short_name: 'CookToBook',
        description: 'Turns typed recipes into a typeset recipe book, with cups converted to grams.',
        theme_color: '#1b6e45',
        background_color: '#f3f5f2',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // From the first visit on, or the first book would not be kept.
        clientsClaim: true,
        skipWaiting: true,
        globPatterns: ['**/*.{html,js,css,woff2,svg,png}'],
        globIgnores: ['**/worker-entry-*', '**/letter-files-*'],
        runtimeCaching: [keep('photo reader', /\/(?:reader\/|assets\/(?:worker-entry|ort-wasm))/, 6), keep('typst', /\/assets\/.*\.wasm$/, 2), keep('book', /\/assets\/.*\.(?:ttf|webp)$/, 60), keep('letters', /\/assets\/(?:letter-files-.*\.js|.*\.woff)$/, 1000)],
      },
    }),
  ],
})
