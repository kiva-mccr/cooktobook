// Purpose: makes the lines of a curved page straight again, before it is read.
// A page of an open book bends towards the middle. The reader works with boxes,
// and a bent line fills its box so badly that it is skipped or misread.
//
// Rules and pitfalls:
// - How it works: a line of text has its ink in the same rows as the piece of
//   text beside it. The shift between the two is the slope there. Slopes from
//   all over the page are made into one smooth surface, which wrong ones
//   (pictures, wood grain) hardly move.
// - Only up and down is corrected, not the narrowing towards the fold.
// - A ready-made model for this (UVDoc) would add about 30 MB to the download.
const across = 10 // knots of the surface
const down = 5

// Where the ink is: darker, or lighter, than what is around it.
function inkIn(gray, width, height) {
  const ink = new Float32Array(gray.length)
  const reach = Math.max(4, Math.round(width / 60))
  for (let x = 0; x < width; x++) {
    let sum = 0
    let count = 0
    for (let y = -reach; y < height; y++) {
      if (y + reach < height) (sum += gray[(y + reach) * width + x]), count++
      if (y - reach - 1 >= 0) (sum -= gray[(y - reach - 1) * width + x]), count--
      if (y >= 0) ink[y * width + x] = Math.min(60, Math.abs(sum / count - gray[y * width + x]))
    }
  }
  return ink
}

// The slope between neighbouring pieces of the page, where it is clear.
function slopesIn(gray, width, height) {
  const ink = inkIn(gray, width, height)
  const wide = Math.round(width / 26)
  const high = Math.round(wide * 3)
  const most = Math.round(wide * 0.4)
  const columns = []
  for (let left = 0; left + wide <= width; left += wide) {
    const rows = new Float32Array(height)
    for (let y = 0; y < height; y++) for (let x = left; x < left + wide; x++) rows[y] += ink[y * width + x] / wide
    columns.push(rows)
  }
  const alike = (a, b, top, shift) => {
    let [sa, sb, saa, sbb, sab] = [0, 0, 0, 0, 0]
    for (let y = top; y < top + high; y++) {
      const [u, v] = [a[y], b[y + shift]]
      ;[sa, sb, saa, sbb, sab] = [sa + u, sb + v, saa + u * u, sbb + v * v, sab + u * v]
    }
    const [va, vb] = [saa - (sa * sa) / high, sbb - (sb * sb) / high]
    return va < high * 4 || vb < high * 4 ? 0 : (sab - (sa * sb) / high) / Math.sqrt(va * vb)
  }
  const found = []
  for (let i = 0; i + 1 < columns.length; i++) {
    for (let top = most; top + high + most < height; top += Math.round(high / 3)) {
      const marks = []
      for (let shift = -most; shift <= most; shift++) marks.push(alike(columns[i], columns[i + 1], top, shift))
      const best = marks.indexOf(Math.max(...marks))
      if (marks[best] < 0.6 || best === 0 || best === marks.length - 1) continue
      const [a, b, c] = marks.slice(best - 1, best + 2)
      found.push({ x: ((i + 1) * wide) / width, y: (top + high / 2) / height, slope: (best - most + (a - c) / (2 * (a - 2 * b + c) || 1)) / wide, sure: marks[best] })
    }
  }
  return found
}

function solve(rows, right) {
  const n = right.length
  for (let i = 0; i < n; i++) {
    let top = i
    for (let j = i + 1; j < n; j++) if (Math.abs(rows[j][i]) > Math.abs(rows[top][i])) top = j
    ;[rows[i], rows[top], right[i], right[top]] = [rows[top], rows[i], right[top], right[i]]
    for (let j = i + 1; j < n; j++) {
      const part = rows[j][i] / rows[i][i]
      if (!part) continue
      for (let k = i; k < n; k++) rows[j][k] -= part * rows[i][k]
      right[j] -= part * right[i]
    }
  }
  const out = new Array(n).fill(0)
  for (let i = n - 1; i >= 0; i--) out[i] = (right[i] - rows[i].reduce((sum, v, k) => (k > i ? sum + v * out[k] : sum), 0)) / rows[i][i]
  return out
}

// The knots around a place, and how much each counts.
function around(x, y) {
  const [u, v] = [Math.min(Math.max(x, 0), 1) * (across - 1), Math.min(Math.max(y, 0), 1) * (down - 1)]
  const [i, j] = [Math.min(Math.floor(u), across - 2), Math.min(Math.floor(v), down - 2)]
  const [a, b] = [u - i, v - j]
  const at = j * across + i
  return [[at, (1 - a) * (1 - b)], [at + 1, a * (1 - b)], [at + across, (1 - a) * b], [at + across + 1, a * b]]
}

function surface(slopes) {
  const n = across * down
  let knots = new Array(n).fill(0)
  for (let round = 0; round < 8; round++) {
    const rows = Array.from({ length: n }, () => new Array(n).fill(0))
    const right = new Array(n).fill(0)
    const add = (terms, value, weight) => {
      for (const [i, a] of terms) {
        right[i] += weight * a * value
        for (const [j, b] of terms) rows[i][j] += weight * a * b
      }
    }
    for (const { x, y, slope, sure } of slopes) {
      const terms = around(x, y)
      const off = Math.abs(terms.reduce((sum, [i, a]) => sum + a * knots[i], 0) - slope)
      add(terms, slope, round ? sure / (1 + (off / 0.03) ** 2) : sure)
    }
    // Smooth, and flat where nothing is known.
    const stiff = slopes.length / n
    for (let j = 0; j < down; j++) {
      for (let i = 0; i < across; i++) {
        const at = j * across + i
        add([[at, 1]], 0, stiff * 0.002)
        if (i > 0 && i < across - 1) add([[at - 1, 1], [at, -2], [at + 1, 1]], 0, stiff * 0.3)
        if (j > 0 && j < down - 1) add([[at - across, 1], [at, -2], [at + across, 1]], 0, stiff * 0.3)
        if (j > 0) add([[at - across, 1], [at, -1]], 0, stiff * 0.05)
      }
    }
    knots = solve(rows, right)
  }
  return (x, y) => around(x, y).reduce((sum, [i, a]) => sum + a * knots[i], 0)
}

/**
 * How far down the ink of each place has moved, as a function of x and y from 0
 * to 1, in widths of the page. Null for a page that is flat already.
 */
export function bendOf(gray, width, height) {
  const slopes = slopesIn(gray, width, height)
  if (slopes.length < 40) return null
  const slope = surface(slopes)
  const steps = 40
  const tables = Array.from({ length: steps + 1 }, (_, j) => {
    const sums = [0]
    for (let i = 0; i < steps; i++) sums.push(sums[i] + slope((i + 0.5) / steps, j / steps) / steps)
    return sums.map((sum) => sum - sums[steps / 2])
  })
  if (Math.max(...tables.flat().map(Math.abs)) < 0.006) return null
  return (x, y) => {
    const [u, v] = [Math.min(Math.max(x, 0), 1) * steps, Math.min(Math.max(y, 0), 1) * steps]
    const [i, j] = [Math.min(Math.floor(u), steps - 1), Math.min(Math.floor(v), steps - 1)]
    const [a, b] = [u - i, v - j]
    return (tables[j][i] * (1 - a) + tables[j][i + 1] * a) * (1 - b) + (tables[j + 1][i] * (1 - a) + tables[j + 1][i + 1] * a) * b
  }
}

/** The pixels (four numbers each) of the page with its lines made straight. */
export function flattened(data, width, height, bend) {
  const out = new Uint8ClampedArray(data.length)
  const step = 16 // the bend is worked out for every 16th place, and drawn between
  for (let y = 0; y < height; y++) {
    let next = bend(0, y / height)
    for (let x0 = 0; x0 < width; x0 += step) {
      const now = next
      next = bend((x0 + step) / width, y / height)
      for (let x = x0; x < Math.min(x0 + step, width); x++) {
        const from = Math.min(Math.max(y + (now + ((next - now) * (x - x0)) / step) * width, 0), height - 1)
        const row = Math.min(Math.floor(from), height - 2)
        const part = from - row
        const a = (row * width + x) * 4
        const to = (y * width + x) * 4
        for (let k = 0; k < 3; k++) out[to + k] = data[a + k] * (1 - part) + data[a + width * 4 + k] * part
        out[to + 3] = 255
      }
    }
  }
  return out
}
