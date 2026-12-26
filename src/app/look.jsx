// Purpose: light or dark. The app looks like the device until someone flips it.
//
// Rules and pitfalls:
// - The choice is `data-look` on the page, and app.css turns that into
//   `color-scheme`. Never set `color-scheme` from here: for older browsers the
//   build rewrites the colours, and only sees what is in the stylesheet.
// - The page is what counts, not what was kept: a browser may keep nothing.
// - index.html sets a kept look before anything is drawn, or the page flashes.
//   It reads the same name, "look".
// - Flipping back to what the device shows forgets the choice, so the app
//   follows the device again.
// - Kept on this device only. It is not synced, nor in a backup.
import { useEffect, useReducer } from 'preact/hooks'
import { recall, remember } from './remember.js'

const root = document.documentElement
const night = () => globalThis.matchMedia?.('(prefers-color-scheme: dark)')
const onDevice = () => (night()?.matches ? 'dark' : 'light')
const shown = () => root.dataset.look || onDevice()

/** Shows this look, or the device's if there is none. The browser's own bar goes along. */
export function wear(look) {
  if (look) root.dataset.look = look
  else delete root.dataset.look
  for (const bar of document.querySelectorAll('meta[data-look]')) {
    const own = bar.dataset.look
    bar.media = !look ? `(prefers-color-scheme: ${own})` : own === look ? 'all' : 'not all'
  }
}
const wearKept = () => {
  const look = recall('look')
  wear(['light', 'dark'].includes(look) ? look : null)
}
wearKept()
// Another tab changed it. Without a name, everything was cleared.
addEventListener('storage', (e) => (e.key === 'look' || e.key === null) && wearKept())

export function LookButton() {
  const [, redraw] = useReducer((n) => n + 1, 0)
  useEffect(() => {
    const device = night()
    device?.addEventListener('change', redraw)
    addEventListener('storage', redraw)
    return () => (device?.removeEventListener('change', redraw), removeEventListener('storage', redraw))
  }, [])
  const other = shown() === 'dark' ? 'light' : 'dark'
  const flip = () => {
    const look = other === onDevice() ? null : other
    remember('look', look)
    wear(look)
    redraw()
  }
  const name = `Switch to ${other}`
  return (
    <button class="btn look" onClick={flip} aria-label={name} title={name}>
      {/* Sun and moon from Lucide (ISC licence) */}
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        {other === 'light' ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></> : <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />}
      </svg>
    </button>
  )
}
