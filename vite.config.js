// Notes: vite.config.js.md
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { makeWorker } from './reader-worker.js'

const jsx = { runtime: 'automatic', importSource: 'preact' }
// Typst is over 25 MB, more than Cloudflare takes, so it is sent packed. The copy sits beside it, so an update removes it.
const typst = fileURLToPath(new URL('node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm', import.meta.url))
const packed = `${typst}.gz`
if (!existsSync(packed)) {
  // In one go, for another build may be reading it.
  writeFileSync(`${packed}.${process.pid}`, gzipSync(readFileSync(typst), { level: 9 }))
  renameSync(`${packed}.${process.pid}`, packed)
}
const worker = makeWorker()
// The library's own worker file is not used, see reader-worker.js. Nor is Typst as it came, see above.
const leaveOut = {
  name: 'leave-out',
  generateBundle(_, files) {
    for (const name of Object.keys(files)) if (/worker-entry-(?!sure)|web_compiler_bg-.*\.wasm$/.test(name)) delete files[name]
  },
}
// The parts of the photo reader: their size, and how much of the download they are.
const readerFiles = [
  'public/reader/det.tar',
  'public/reader/rec.tar',
  'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm',
  worker,
].map((name) => {
  const file = readFileSync(new URL(name, import.meta.url))
  return { bytes: file.length, weight: gzipSync(file, { level: 1 }).length }
})
const keep = (cacheName, urlPattern, maxEntries) => ({
  urlPattern,
  handler: 'CacheFirst',
  options: { cacheName, expiration: { maxEntries }, cacheableResponse: { statuses: [200] } },
})

export default defineConfig({
  test: { testTimeout: 20000 }, // printing takes a while on a busy computer
  base: './',
  define: { __READER_FILES__: JSON.stringify(readerFiles), __TYPST_BYTES__: statSync(packed).size },
  worker: { format: 'es' }, // it is in several files
  oxc: { jsx },
  resolve: {
    alias: [
      {
        find: /^(?:@techstark\/opencv-js|clipper-lib|onnxruntime-web)$/,
        replacement: fileURLToPath(new URL('src/app/nothing.js', import.meta.url)),
      },
    ],
  },
  optimizeDeps: {
    exclude: ['@paddleocr/paddleocr-js'],
    include: ['@paddleocr/paddleocr-js > js-yaml'],
    rolldownOptions: { transform: { jsx } },
  },
  plugins: [
    leaveOut,
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      manifest: {
        name: 'Crumbmark',
        short_name: 'Crumbmark',
        description: 'Turns typed recipes into a typeset recipe book, with cups converted to grams.',
        theme_color: '#1b6e45',
        background_color: '#f3f5f2',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-round.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // From the first visit on, or the first book would not be kept.
        clientsClaim: true,
        skipWaiting: true,
        globPatterns: ['**/*.{html,js,css,woff2,svg,png}'],
        globIgnores: ['**/worker-entry-*', '**/letter-files-*', 'last-version.js'],
        importScripts: ['last-version.js'],
        runtimeCaching: [
          keep('photo reader', /\/(?:reader\/|assets\/(?:worker-entry|ort-wasm))/, 6),
          keep('typst', /\/assets\/.*\.(?:wasm|gz)$/, 2),
          keep('book', /\/assets\/.*\.(?:ttf|webp)$/, 60),
          keep('letters', /\/assets\/(?:letter-files-.*\.js|.*\.woff)$/, 1000),
          // Filled by public/last-version.js. After those above, so that it only gets what no other has.
          {
            urlPattern: /\/assets\/.*\.js$/,
            handler: 'CacheFirst',
            options: { cacheName: 'last version', cacheableResponse: { statuses: [200] } },
          },
        ],
      },
    }),
  ],
})
