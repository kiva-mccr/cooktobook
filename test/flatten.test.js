// The lines of a curved page become straight, and a flat page is left alone.
import { createCanvas } from '@napi-rs/canvas'
import { expect, test } from 'vitest'
import { bendOf, flattened } from '../src/app/flatten.js'

const width = 900
const height = 1100
// Rows of made-up letters that sink by `bend(x)` pixels.
function page(bend) {
  const canvas = createCanvas(width, height)
  const ink = canvas.getContext('2d')
  ink.fillStyle = '#eee'
  ink.fillRect(0, 0, width, height)
  ink.fillStyle = '#222'
  for (let y = 60; y < height - 80; y += 34)
    for (let x = 60, i = 0; x < width - 60; x += 11, i++) if (i % 6 !== 5) ink.fillRect(x, y + bend(x), 7, i % 4 === 1 ? 20 : 14)
  return ink.getImageData(0, 0, width, height).data
}
const grayOf = (data) => Float32Array.from({ length: width * height }, (_, i) => data[i * 4])
const curve = (x) => 60 * (x / width) ** 3

test('finds how far a page is bent, and makes it flat', () => {
  const data = page(curve)
  const bend = bendOf(grayOf(data), width, height)
  const sunk = (x) => (bend(x / width, 0.5) - bend(0.2, 0.5)) * width
  for (const x of [300, 500, 700]) expect(Math.abs(sunk(x) - (curve(x) - curve(180)))).toBeLessThan(4)
  const flat = flattened(data, width, height, bend)
  const left = bendOf(grayOf(flat), width, height)
  expect(left ? Math.abs(left(0.85, 0.5) - left(0.15, 0.5)) * width : 0).toBeLessThan(12)
})

test('hardly moves a flat page, and not an empty one', () => {
  const bend = bendOf(grayOf(page(() => 0)), width, height) ?? (() => 0)
  for (const x of [0, 0.3, 0.7, 1]) for (const y of [0.1, 0.5, 0.9]) expect(Math.abs(bend(x, y)) * width).toBeLessThan(8)
  expect(bendOf(new Float32Array(width * height).fill(200), width, height)).toBe(null)
})
