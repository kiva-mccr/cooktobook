// Purpose: checks the app's look: text dark enough to read, and every font it names is loaded.
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const css = readFileSync('src/app/app.css', 'utf8')
const main = readFileSync('src/app/main.jsx', 'utf8')
const tokens = Object.fromEntries(
  [...css.matchAll(/--([\w-]+): light-dark\((#\w+), (#\w+)\)/g)].map(([, name, light, dark]) => [name, [light, dark]]),
)

/** How bright a colour is, from 0 to 1 (the WCAG formula). */
function light(hex) {
  const long = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1)
  const [r, g, b] = [0, 2, 4]
    .map((i) => parseInt(long.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05)

const kinds = ['quantity', 'unit', 'ingredient', 'brand', 'preparation']
const text = [
  ['ink', 'bg'],
  ['ink', 'card'],
  ['soft', 'bg'],
  ['soft', 'card'],
  ['go', 'bg'],
  ['go', 'card'],
  ['on-go', 'go'],
  ['on-warn', 'warn'],
  ['ink', 'warn'],
  ['stop', 'bg'],
  ['stop', 'card'],
  ['on-stop', 'stop'],
  ...kinds.map((k) => ['ink', `${k}-bg`]),
]
const shapes = [
  ['edge', 'bg'],
  ['edge', 'card'],
  ...kinds.flatMap((k) => [
    [k, 'card'],
    [k, `${k}-bg`],
  ]),
]

test.each([
  ['light', 0],
  ['dark', 1],
])('text and borders stand out enough on a %s screen', (_, at) => {
  for (const [front, back] of text) expect(contrast(tokens[front][at], tokens[back][at]), `${front} on ${back}`).toBeGreaterThanOrEqual(4.5)
  for (const [front, back] of shapes) expect(contrast(tokens[front][at], tokens[back][at]), `${front} on ${back}`).toBeGreaterThanOrEqual(3)
})

test('every font the look names is loaded, so it works offline', () => {
  const named = [...css.matchAll(/--(?:serif|sans): ["']?([\w ]+?)["']?,/g)].map((m) => m[1])
  expect(named).toEqual(['Bitter', 'Source Sans 3'])
  for (const name of named) expect(main).toContain(`@fontsource/${name.toLowerCase().replaceAll(' ', '-')}/`)
  expect(css).not.toMatch(/Newsreader|Plex/)
})

test('no rule for something else also changes a note, whose class is its kind', () => {
  expect(css).not.toMatch(/^\s*\.(?:story|tip|warning)\b/m)
})
