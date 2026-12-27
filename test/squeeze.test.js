// Purpose: print that is squeezed towards the fold is found and made wide again,
// and a flat page is left alone. Also the light of the pictures people see.
import { expect, test } from 'vitest'
import { clearer } from '../src/app/contrast.js'
import { columnsFor, squeezeOf } from '../src/app/squeeze.js'

const width = 1200
// The real place of a spot on a page that bends away after 900: more than twice as narrow.
const bend = (x) => (x < 900 ? x : 900 + 300 * Math.log(1 + (x - 900) / 300))
const texts = [
  'Stir the flour into the butter and cook until it is golden brown all over',
  'Pour in the milk slowly while you whisk so that no lumps are left in it',
  'Season the sauce with salt and nutmeg and keep it warm until it is needed',
  'Layer the noodles with the sauce and the cheese and bake for half an hour',
  'Let the dish rest for ten minutes before you cut it into large squares',
  'roll the dough out on a floured board and cut it into rounds or strips',
  'warm the oil in a deep pan and fry a few pieces at a time until crisp',
  'mash the beans with a fork and stir them into the soup to thicken it',
]
const page = (place, pitch = 17.5) =>
  texts.map((text, n) => {
    let x = 40 + n * 6
    return { text, places: [...text].map((sign) => place((x += pitch * (/[iltfrj ]/.test(sign) ? 0.6 : /[mwA-Z]/.test(sign) ? 1.4 : 1)))) }
  })

test('a flat page, large or small print, and too little text are left alone', () => {
  expect(
    squeezeOf(
      page((x) => x),
      width,
    ),
  ).toBe(null)
  expect(squeezeOf([...page((x) => x, 9), ...page((x) => x)], width)).toBe(null)
  expect(squeezeOf(page(bend).slice(0, 2), width)).toBe(null)
  expect(squeezeOf([], width)).toBe(null)
  expect(squeezeOf([{ text: '1 cup', places: [] }], width)).toBe(null)
})

test('two columns with another size of print are not taken for a bend', () => {
  const left = page((x) => x * 0.35, 14).map((l) => ({ text: l.text.slice(0, 40), places: l.places.slice(0, 40) }))
  const right = page((x) => 620 + x * 0.45, 17)
  expect(squeezeOf([...left, ...right], width)).toBe(null)
})

test('squeezed print is made wider where it is squeezed, and nowhere else', () => {
  const wider = squeezeOf(page(bend), width)
  // The first few are the margin, where nothing is printed.
  expect(Math.max(...wider.slice(4, 16))).toBeLessThan(1.3)
  expect(wider.at(-1)).toBeGreaterThan(1.5)
  const from = columnsFor(wider, width)
  expect(from.length).toBeGreaterThan(width)
  expect(from.length).toBeLessThan(width * 1.4)
  expect(from.at(-1)).toBeLessThan(width)
  expect(from.every((x, i) => !i || x > from[i - 1])).toBe(true)
})

test('a shadow goes away and the print gets darker', () => {
  const [w, h] = [320, 160]
  const data = new Uint8ClampedArray(w * h * 4)
  const isInk = (x, y) => y % 10 < 3 && x % 7 < 2
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.fill(isInk(x, y) ? 60 : 230 - x / 3, (y * w + x) * 4, (y * w + x) * 4 + 3)
  clearer(data, w, h)
  const at = (x, y) => data[(y * w + x) * 4]
  expect(at(4, 85)).toBeGreaterThan(230)
  expect(at(312, 85)).toBeGreaterThan(230)
  expect(at(7, 80)).toBeLessThan(40)
})

test('an empty picture stays a picture', () => {
  const data = new Uint8ClampedArray(64 * 64 * 4)
  clearer(data, 64, 64)
  expect(data.every((v) => v === 0)).toBe(true)
})

test('white print on a grey panel stays readable', () => {
  const [w, h] = [320, 160]
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) data.fill(y % 10 < 3 && x % 7 < 2 ? 255 : 150, (y * w + x) * 4, (y * w + x) * 4 + 3)
  clearer(data, w, h)
  expect(data[(80 * w + 7) * 4] - data[(85 * w + 4) * 4]).toBeGreaterThan(90)
})
