// Purpose: takes shadows out of a photo of a page and makes the print stand out.
//
// Rules and pitfalls:
// - The paper around each spot becomes light, and the ink on it dark. Where there
//   is no paper (a dark screen, a picture of food) nothing may change much, so the
//   gain is limited.
const cells = 32 // across the longest side

/** `data` is RGBA and is changed. */
export function clearer(data, width, height) {
  const size = Math.max(width, height) / cells
  const [wide, high] = [Math.ceil(width / size), Math.ceil(height / size)]
  // The paper is the lightest part of a cell and the ink the darkest, but for a few specks.
  const [papers, inks] = [new Float32Array(wide * high), new Float32Array(wide * high)]
  const step = Math.max(1, Math.floor(size / 40))
  for (let cy = 0; cy < high; cy++) {
    for (let cx = 0; cx < wide; cx++) {
      const count = new Uint32Array(256)
      let n = 0
      for (let y = Math.floor(cy * size); y < Math.min(height, (cy + 1) * size); y += step) {
        for (let x = Math.floor(cx * size); x < Math.min(width, (cx + 1) * size); x += step) {
          const i = (y * width + x) * 4
          count[(data[i] * 77 + data[i + 1] * 151 + data[i + 2] * 28) >> 8]++
          n++
        }
      }
      const at = (part) => {
        let sum = 0
        for (let v = 0; v < 256; v++) if ((sum += count[v]) >= n * part) return v
        return 255
      }
      // Letters that are lighter than what is around them are what must stay light.
      const [ground, light] = [at(0.85), at(0.97)]
      papers[cy * wide + cx] = light > ground + 40 ? light : ground
      inks[cy * wide + cx] = at(0.02)
    }
  }
  const smooth = (from) => from.map((_, i) => {
    let [sum, n] = [0, 0]
    const [cx, cy] = [i % wide, Math.floor(i / wide)]
    for (let y = Math.max(0, cy - 1); y <= Math.min(high - 1, cy + 1); y++) for (let x = Math.max(0, cx - 1); x <= Math.min(wide - 1, cx + 1); x++) (sum += from[y * wide + x]), n++
    return sum / n
  })
  const [paper, dark] = [smooth(papers), smooth(inks)]
  const between = (from, x, y) => {
    const [u, v] = [Math.min(wide - 1, Math.max(0, x / size - 0.5)), Math.min(high - 1, Math.max(0, y / size - 0.5))]
    const [i, j] = [Math.floor(u), Math.floor(v)]
    const [a, b] = [u - i, v - j]
    const [r, d] = [Math.min(wide - 1, i + 1), Math.min(high - 1, j + 1)]
    return (from[j * wide + i] * (1 - a) + from[j * wide + r] * a) * (1 - b) + (from[d * wide + i] * (1 - a) + from[d * wide + r] * a) * b
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = between(paper, x, y)
      const low = Math.min(between(dark, x, y), p * 0.6)
      const gain = Math.min(4, 245 / Math.max(1, p - low))
      const i = (y * width + x) * 4
      for (let c = 0; c < 3; c++) data[i + c] = (data[i + c] - low) * gain
    }
  }
}
