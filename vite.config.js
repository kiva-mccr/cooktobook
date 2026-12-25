// Purpose: build settings for the site.
//
// Rules and pitfalls:
// - `base` must match the repository name, because GitHub Pages serves the site
//   from /cooktobook/. If it is wrong, the page loads without its styles.
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/cooktobook/',
})
