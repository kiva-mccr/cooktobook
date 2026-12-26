// Purpose: finds a small fraction, such as ⅔, at the start of a line in a photo.
//
// The text reader misreads those. So the upper and the lower digit are cut out
// here, to be read again as "2/3" in letters of the usual size.
//
// Rules and pitfalls:
// - `gray` has one byte for each pixel, 0 for black, of a line that is about 96
//   pixels tall. Nothing here needs a browser.
// - Ink that runs together hides a digit, and thin ink breaks. That is why
//   several limits between ink and paper are tried.
// - No library: this is one narrow job, and the reader's own library does not
//   offer its image tools.

/** The limit between ink and paper that parts the pixels best (Otsu's method). */
export function inkLimit(gray) {
  const count = new Array(256).fill(0)
  for (const v of gray) count[v]++
  const sum = count.reduce((all, n, v) => all + n * v, 0)
  let [below, dark, best, limit] = [0, 0, 0, 128]
  for (let v = 0; v < 256; v++) {
    below += count[v]
    dark += v * count[v]
    const above = gray.length - below
    if (!below || !above) continue
    const between = below * above * (dark / below - (sum - dark) / above) ** 2
    if (between > best) [best, limit] = [between, v]
  }
  return limit + 1
}

/** Every connected shape of ink, from left to right. `map` says which pixel is in which. */
export function shapesIn(gray, width, limit) {
  const map = new Int32Array(gray.length)
  const shapes = []
  const height = gray.length / width
  const todo = []
  for (let first = 0; first < gray.length; first++) {
    if (gray[first] >= limit || map[first]) continue
    const id = shapes.length + 1
    let [left, top, right, bottom, area] = [width, height, 0, 0, 0]
    map[first] = id
    todo.push(first)
    while (todo.length) {
      const at = todo.pop()
      const x = at % width
      const y = (at - x) / width
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
      area++
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const next = ny * width + nx
          if (gray[next] >= limit || map[next]) continue
          map[next] = id
          todo.push(next)
        }
      }
    }
    shapes.push({ id, x: left, y: top, w: right - left + 1, h: bottom - top + 1, area })
  }
  return { map, shapes: shapes.filter((s) => s.area > 25 && s.h > 6).sort((a, b) => a.x - b.x) }
}

const middle = (values, part = 0.5) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) * part)]
const usual = (shapes) => middle(shapes.map((s) => s.h), 0.85)
// The box to tick before an ingredient on a website: square, and mostly empty.
const isTickBox = (s) => s.w > 0.8 * s.h && s.area < 0.35 * s.w * s.h

function fractionAt(gray, width, limit) {
  const { map, shapes } = shapesIn(gray, width, limit)
  if (!shapes.length) return
  const tall = usual(shapes)
  const base = middle(shapes.filter((s) => s.h > 0.7 * tall).map((s) => s.y + s.h))
  const small = (s) => s.h > 0.28 * tall && s.h < 0.78 * tall && s.w < 0.8 * tall
  for (const upper of shapes) {
    if (upper.x > 3.2 * tall) return
    if (!small(upper) || upper.y + upper.h > base - 0.28 * tall) continue
    const lower = shapes.find((s) => s !== upper && small(s) && s.y > upper.y + 0.22 * tall && Math.abs(s.y + s.h - base) < 0.3 * tall && s.x - upper.x > -0.3 * tall && s.x - upper.x < 1.1 * tall && Math.abs(s.h - upper.h) < 0.3 * Math.max(s.h, upper.h))
    if (!lower) continue
    const before = shapes.filter((s) => s.x + s.w <= upper.x + 0.12 * tall && s.h > 0.6 * tall && Math.abs(s.y + s.h - base) < 0.25 * tall && !isTickBox(s))
    // Only digits right beside it, not the side of a box to tick.
    const whole = []
    for (const s of before.reverse()) if ((whole[0]?.x ?? upper.x) - (s.x + s.w) < 0.45 * tall) whole.unshift(s)
    else break
    if (whole.length < 3) return { map, whole, upper, lower }
  }
}

/** Where a small fraction may be: one answer for each limit that gives another one. */
export function fractionsIn(gray, width) {
  const limit = inkLimit(gray)
  const found = [1, 0.8, 0.62, 1.15].map((part) => fractionAt(gray, width, limit * part)).filter(Boolean)
  const key = ({ whole, upper, lower }) => [whole.length, ...[upper, lower].flatMap((s) => [s.x, s.y, s.w, s.h].map((v) => Math.round(v / 6)))].join()
  return found.filter((one, i) => found.findIndex((other) => key(other) === key(one)) === i)
}

/** Whether the first `many` shapes are all ordinary digits, as in "1/3" typed out. */
export function isTyped(gray, width, many) {
  const { shapes } = shapesIn(gray, width, inkLimit(gray))
  const tall = shapes.length && usual(shapes)
  const first = shapes.filter((s) => !isTickBox(s)).slice(0, many)
  return first.length === many && first.every((s) => s.h > 0.72 * tall && s.w < s.h)
}
