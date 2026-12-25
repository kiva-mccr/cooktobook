// Purpose: build settings for the site, and what is kept for offline use.
//
// Rules and pitfalls:
// - `base` must match the repository name, because GitHub Pages serves the site
//   from /cooktobook/. If it is wrong, the page loads without its styles.
// - A new version is fetched in the background and shown the next time the app
//   is opened. It never reloads the page, because someone may be typing.
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: '/cooktobook/',
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  plugins: [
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
      workbox: { globPatterns: ['**/*.{html,js,css,woff2,svg,png}'] },
    }),
  ],
})
