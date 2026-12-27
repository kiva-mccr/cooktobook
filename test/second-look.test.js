// Purpose: finding small fractions in the picture of a line, drawn here in a font.
import { fileURLToPath } from 'node:url'
import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import { expect, test } from 'vitest'
import { fractionsIn, inkLimit, isTyped } from '../src/app/second-look.js'

GlobalFonts.registerFromPath(
  fileURLToPath(new URL('../node_modules/@fontsource/source-sans-3/files/source-sans-3-latin-400-normal.woff2', import.meta.url)),
  'Test',
)

// `parts` are [text, size, x, y]: a small fraction is drawn from ordinary digits.
function draw(parts, extra) {
  const canvas = createCanvas(520, 112)
  const ink = canvas.getContext('2d')
  ink.fillStyle = '#f4efe2'
  ink.fillRect(0, 0, 520, 112)
  ink.fillStyle = '#222'
  for (const [text, size, x, y] of parts) {
    ink.font = `${size}px Test`
    ink.fillText(text, x, y)
  }
  extra?.(ink)
  const { data } = ink.getImageData(0, 0, 520, 112)
  return Uint8ClampedArray.from({ length: 520 * 112 }, (_, i) => data[i * 4])
}
const stroke = (x) => (ink) => {
  ink.lineWidth = 4
  ink.strokeStyle = '#222'
  ink.beginPath()
  ink.moveTo(x, 84)
  ink.lineTo(x + 24, 28)
  ink.stroke()
}
const twoThirds = (x) => [
  ['2', 44, x, 52],
  ['3', 44, x + 36, 84],
]

test('a small fraction, with and without a whole number', () => {
  const [alone] = fractionsIn(draw([...twoThirds(20), ['cup flour', 80, 100, 84]], stroke(36)), 520)
  expect(alone.whole).toHaveLength(0)
  expect(alone.upper.x).toBeLessThan(alone.lower.x)
  expect(alone.upper.y).toBeLessThan(alone.lower.y)
  const [mixed] = fractionsIn(draw([['1', 80, 14, 84], ...twoThirds(60), ['cups', 80, 140, 84]], stroke(76)), 520)
  expect(mixed.whole).toHaveLength(1)
})

test('a box to tick is no digit', () => {
  const gray = draw([...twoThirds(120), ['cup', 80, 200, 84]], (ink) => (stroke(136)(ink), ink.strokeRect(14, 30, 54, 54)))
  expect(fractionsIn(gray, 520)[0].whole).toHaveLength(0)
})

test('ordinary digits are no small fraction', () => {
  const gray = draw([['1/3 cup', 80, 14, 84]])
  expect(fractionsIn(gray, 520)).toEqual([])
  expect(isTyped(gray, 520, 3)).toBe(true)
  expect(isTyped(draw([...twoThirds(20), ['cup', 80, 100, 84]], stroke(36)), 520, 3)).toBe(false)
  expect(fractionsIn(draw([['3 eggs', 80, 14, 84]]), 520)).toEqual([])
})

test('an empty picture', () => {
  const gray = new Uint8ClampedArray(520 * 112).fill(255)
  expect(inkLimit(gray)).toBeGreaterThan(0)
  expect(fractionsIn(gray, 520)).toEqual([])
  expect(isTyped(gray, 520, 3)).toBe(false)
})
