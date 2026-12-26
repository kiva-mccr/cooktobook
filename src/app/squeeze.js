// Purpose: gives letters their normal width again where a page bends into the
// fold and they stand closer together. flatten.js only corrects up and down.
//
// Rules and pitfalls:
// - How it works: the reader says where on the line each letter is. How far they
//   are apart, compared with how wide those letters usually are, is the width of
//   the print at that spot. What the lines agree on is the bend of the page.
// - Each line has its own size of print, so a line only counts for how it changes
//   along the way. A page with only short lines says nothing.
// - Only widening, and never more than `most`: there is no more detail to win.
const knots = 25 // across the photo
const most = 2.5
const reach = 4 // letters

// About how wide a letter is, in most fonts. An "n" is 1.
const widths = { i: 0.5, j: 0.5, l: 0.5, I: 0.6, t: 0.65, f: 0.6, r: 0.7, s: 0.85, m: 1.55, w: 1.4, M: 1.6, W: 1.75, ' ': 0.5 }
const widthOf = (sign) => widths[sign] ?? (/[.,;:'!|]/.test(sign) ? 0.5 : /\p{Lu}/u.test(sign) ? 1.25 : 1)
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]

/** The spots that tell something: { line, x, size }. `size` is the logarithm of the width. */
function spotsIn(lines) {
  const spots = []
  lines.forEach(({ text, places }, line) => {
    const signs = [...text]
    if (signs.length !== places.length || signs.length < 18) return
    for (let i = 0; i + reach < signs.length; i++) {
      // Amounts are set in all kinds of widths.
      if (/[^\p{L}\s.,;:'’()-]/u.test(signs.slice(i, i + reach + 1).join(''))) continue
      const usual = signs.slice(i, i + reach + 1).reduce((all, sign, n) => all + widthOf(sign) * (n === 0 || n === reach ? 0.5 : 1), 0)
      const real = places[i + reach] - places[i]
      if (real > 0) spots.push({ line, x: (places[i] + places[i + reach]) / 2, size: Math.log(real / usual) })
    }
  })
  return spots
}

// The straight line through what is seen around a knot, at the knot. Far ones
// count less, and so do those that do not fit.
function trend(some, at, room) {
  let [level, slope] = [middle(some.map((s) => s.y)), 0]
  for (let round = 0; round < 3; round++) {
    let [n, x1, x2, y1, xy] = [0, 0, 0, 0, 0]
    for (const { x, y } of some) {
      const u = (x - at) / room
      const weight = (1 - u * u) / (1 + ((y - level - slope * u) / 0.12) ** 2)
      ;[n, x1, x2, y1, xy] = [n + weight, x1 + weight * u, x2 + weight * u * u, y1 + weight * y, xy + weight * u * y]
    }
    const spread = n * x2 - x1 * x1
    slope = spread > n * n * 0.01 ? (n * xy - x1 * y1) / spread : 0
    level = (y1 - slope * x1) / n
  }
  return level
}

/** How much wider the page must be made at each of the knots, or null if it is fine. `lines` are { text, places }, a place for each letter. */
export function squeezeOf(lines, width) {
  const spots = spotsIn(lines)
  const used = [...new Set(spots.map((s) => s.line))]
  if (used.length < 4) return null
  let curve = Array(knots).fill(0)
  let seen
  const at = (x) => {
    const u = Math.min(knots - 1.001, Math.max(0, (x / width) * (knots - 1)))
    const i = Math.floor(u)
    return curve[i] + (curve[i + 1] - curve[i]) * (u - i)
  }
  const own = {}
  const near = Array.from({ length: knots }, (_, k) => spots.filter(({ x }) => Math.abs((x / width) * (knots - 1) - k) < 1.6))
  for (let round = 0, moved = 1; round < 25 && moved > 0.003; round++) {
    const last = curve
    for (const line of used) own[line] = middle(spots.filter((s) => s.line === line).map((s) => s.size - at(s.x)))
    seen = near.map((some, k) => (new Set(some.map((s) => s.line)).size >= 5 ? trend(some.map((s) => ({ x: s.x, y: s.size - own[s.line] })), (k * width) / (knots - 1), (1.7 * width) / (knots - 1)) : null))
    // Where nothing is printed the bend goes on for one step.
    curve = seen.map((v, k) => {
      if (v !== null) return v
      for (let d = 1; d < knots; d++) {
        for (const [i, inner] of [[k - d, k - d - 1], [k + d, k + d + 1]]) if (seen[i] != null) return seen[i] + Math.min(0, seen[i] - (seen[inner] ?? seen[i]))
      }
      return 0
    })
    moved = Math.max(...curve.map((v, k) => Math.abs(v - last[k])))
  }
  // Columns that no line connects can't be compared, so each has its own normal.
  const place = (x) => Math.round((x / width) * (knots - 1))
  const reaches = used.map((line) => spots.filter((s) => s.line === line).map((s) => place(s.x))).map((all) => [Math.min(...all), Math.max(...all)])
  // The margins belong to the column beside them.
  const [first, last] = [reaches.map(([from]) => from).sort((a, b) => a - b)[2], reaches.map(([, to]) => to).sort((a, b) => b - a)[2]]
  const parts = [[0]]
  for (let k = 1; k < knots; k++) k <= first || k > last || reaches.filter(([from, to]) => from < k && to >= k).length >= 3 ? parts.at(-1).push(k) : parts.push([k])
  const wider = parts.flatMap((part) => {
    const normal = middle(part.map((k) => curve[k]))
    return part.map((k) => Math.min(most, Math.max(1, Math.exp(normal - curve[k]))))
  })
  // Only what was seen decides, not what goes on from there.
  return wider.some((v, k) => v > 1.3 && seen[k] !== null) ? wider : null
}

/** For each column of the new picture, the column of the old one. */
export function columnsFor(wider, width) {
  const from = []
  for (let x = 0; x < width - 1; ) {
    from.push(x)
    const u = (x / width) * (knots - 1)
    const i = Math.min(knots - 2, Math.floor(u))
    x += 1 / (wider[i] + (wider[i + 1] - wider[i]) * (u - i))
  }
  return from
}
