// Purpose: reads the text in a photo of a printed recipe, on this device.
//
// Rules and pitfalls:
// - The photo never leaves the device. PaddleOCR.js would load its parts from
//   other sites, so all of them are named here: the two models are in
//   public/reader, the program that runs them comes from onnxruntime-web.
// - onnxruntime-web must be the version that PaddleOCR.js was built with, now
//   1.24.3. Look for "onnxruntime-web@" in its files before updating either.
// - The reader drops a line that fills its box badly, without a word. So pages
//   are made flat first (flatten.js), and it is told to be less strict.
// - Shrink the photo first, and read one line at a time. At full size a page
//   takes 2 GB of memory. The second look needs the full size.
// - The reader does turn a sideways line, but only one way, and not one that is
//   upside down. So the photo is turned and read again. See turnOf().
// - Browsers keep the models for good. A new model needs a new file name.
// - What is shown is corrected in shape and light. originals says where each spot
//   was in the photo itself, so a step that moves pixels must add itself there.
// - All is loaded for the first photo only (about 40 MB) and stopped after each,
//   because phones close pages that hold on to so much memory.
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm?url'
import mjs from 'onnxruntime-web/ort-wasm-simd-threaded.jsep.mjs?url'
import { maybeAmount, sureness, turnOf } from '../engine/photo-text.js'
import { clearer } from './contrast.js'
import { bendOf, flattened } from './flatten.js'
import { columnsFor, squeezeOf } from './squeeze.js'
import worker from '../../node_modules/.reader/worker-entry-sure.js?url'
import { readWords, spread } from '../engine/unsure.js'
import { getReader } from './reader-files.js'
import { fractionsIn, isTyped } from './second-look.js'
import { Unreadable } from './word.js'

const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width: Math.round(width), height: Math.round(height) })
const inkOf = (canvas) => canvas.getContext('2d', { willReadFrequently: true })

// For each corrected photo: the one it was made from, and where a spot was there.
const originals = new WeakMap()

function madeFrom(before, out, back) {
  const first = originals.get(before)
  originals.set(out, first ? { photo: first.photo, back: (spot) => first.back(back(spot)) } : { photo: before, back })
  return out
}

/** The photo with at most this many pixels, the right way up. */
function sized(image, pixels) {
  const part = Math.min(1, Math.sqrt(pixels / (image.width * image.height)))
  const out = canvas(image.width * part, image.height * part)
  const ink = inkOf(out)
  ink.imageSmoothingQuality = 'high'
  ink.drawImage(image, 0, 0, out.width, out.height)
  return out
}

/** The photo turned by 90, 180 or 270 degrees, clockwise. */
function turned(photo, degrees) {
  const out = degrees === 180 ? canvas(photo.width, photo.height) : canvas(photo.height, photo.width)
  const ink = inkOf(out)
  ink.translate(out.width / 2, out.height / 2)
  ink.rotate((degrees * Math.PI) / 180)
  ink.drawImage(photo, -photo.width / 2, -photo.height / 2)
  return out
}

/** The photo with the lines of a curved page made straight. */
function flat(photo) {
  let out = photo
  // What is left of a strong bend goes the second time.
  for (let i = 0; i < 2; i++) {
    const small = sized(out, 1e6)
    const bend = bendOf(grayOf(small), small.width, small.height)
    if (!bend) break
    const { width, height } = out
    const pixels = inkOf(out).getImageData(0, 0, width, height)
    out = madeFrom(out, canvas(width, height), ([x, y]) => [x, y + bend(x / width, y / height) * width])
    inkOf(out).putImageData(new ImageData(flattened(pixels.data, width, height, bend), width, height), 0, 0)
  }
  return out
}

/** The photo with squeezed print made as wide as the rest. */
function widened(photo, wider) {
  const from = columnsFor(wider, photo.width)
  // No bigger than the photo may be, for the memory of a phone.
  const part = Math.min(1, Math.sqrt(12e6 / (from.length * photo.height)))
  const out = canvas(from.length * part, photo.height * part)
  const ink = inkOf(out)
  for (let i = 0; i < out.width; i++) ink.drawImage(photo, from[Math.min(from.length - 1, Math.floor(i / part))], 0, 1, photo.height, i, 0, 1, out.height)
  return madeFrom(photo, out, ([x, y]) => [from[Math.max(0, Math.min(from.length - 1, Math.floor(x / part)))], y / part])
}

const addressOf = (picture) => picture.toDataURL('image/jpeg', 0.75)

/** Null when there is no memory for it. A photo can be checked without. */
function copyOf(photo) {
  try {
    return sized(photo, Infinity)
  } catch {
    return null
  }
}

/** The photo with even light and dark print, to look at. It reads no better. */
function clear(photo) {
  const pixels = inkOf(photo).getImageData(0, 0, photo.width, photo.height)
  clearer(pixels.data, photo.width, photo.height)
  inkOf(photo).putImageData(pixels, 0, 0)
}

/** A line cut out and set straight. `room` is the space around it, in line heights. */
function cut(photo, corners, tall, { room, longest }) {
  const [a, b, , d] = corners
  const across = Math.hypot(b[0] - a[0], b[1] - a[1])
  const down = Math.hypot(d[0] - a[0], d[1] - a[1])
  const part = tall / down
  const edge = room * tall
  const out = canvas(Math.max(1, Math.min(across * part + 2 * edge, longest)), tall + 2 * edge)
  const ink = inkOf(out)
  ink.fillStyle = '#fff'
  ink.fillRect(0, 0, out.width, out.height)
  ink.imageSmoothingQuality = 'high'
  const turn = new DOMMatrix([(b[0] - a[0]) / across, (b[1] - a[1]) / across, (d[0] - a[0]) / down, (d[1] - a[1]) / down, a[0], a[1]]).inverse()
  ink.setTransform(new DOMMatrix().translate(edge, edge).scale(part).multiply(turn))
  ink.drawImage(photo, 0, 0)
  return out
}

function grayOf(picture) {
  const { data } = inkOf(picture).getImageData(0, 0, picture.width, picture.height)
  const gray = new Uint8ClampedArray(data.length / 4)
  for (let i = 0; i < gray.length; i++) gray[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]
  const low = gray.reduce((a, b) => Math.min(a, b), 255)
  const high = gray.reduce((a, b) => Math.max(a, b), 0)
  return high > low ? gray.map((v) => ((v - low) * 255) / (high - low)) : gray
}

// Draws each fraction again as "1 2/3" in large digits, one under the other.
const row = 96
const digit = 44
function sheetOf(fractions) {
  const sheet = canvas(420, row * fractions.length + 40)
  const ink = inkOf(sheet)
  ink.fillStyle = '#fff'
  ink.fillRect(0, 0, sheet.width, sheet.height)
  fractions.forEach(({ gray, width, map, whole, upper, lower }, i) => {
    const top = 40 + i * row
    let x = 60
    const put = (shape) => {
      const picture = canvas(shape.w, shape.h)
      const pixels = new ImageData(shape.w, shape.h)
      for (let py = 0; py < shape.h; py++) {
        for (let px = 0; px < shape.w; px++) {
          const at = (shape.y + py) * width + shape.x + px
          const v = map[at] === shape.id ? gray[at] : 255
          pixels.data.set([v, v, v, 255], (py * shape.w + px) * 4)
        }
      }
      inkOf(picture).putImageData(pixels, 0, 0)
      const wide = (shape.w * digit) / shape.h
      ink.imageSmoothingQuality = 'high'
      ink.drawImage(picture, x, top, wide, digit)
      x += wide + 7
    }
    whole.forEach(put)
    if (whole.length) x += 18
    put(upper)
    ink.lineWidth = 4
    ink.beginPath()
    ink.moveTo(x, top + digit + 3)
    ink.lineTo(x + 16, top - 3)
    ink.stroke()
    x += 23
    put(lower)
  })
  return sheet
}

const blobOf = (picture) => new Promise((done, fail) => picture.toBlob((blob) => (blob ? done(blob) : fail(new Error('no picture'))), 'image/jpeg', 0.92))

async function startReader() {
  const { PaddleOCR } = await import('@paddleocr/paddleocr-js')
  const model = (name) => ({ url: new URL(`${import.meta.env.BASE_URL}reader/${name}.tar`, location.href).href })
  const reader = await PaddleOCR.create({
    worker: { createWorker: () => new Worker(worker, { type: 'module' }) },
    textDetectionModelName: 'PP-OCRv6_small_det',
    textDetectionModelAsset: model('det'),
    textRecognitionModelName: 'PP-OCRv6_small_rec',
    textRecognitionModelAsset: model('rec'),
    textRecognitionBatchSize: 1,
    ortOptions: { backend: 'wasm', numThreads: 1, wasmPaths: { mjs: new URL(mjs, location.href).href, wasm: new URL(wasm, location.href).href } },
  })
  const read = async (picture) => {
    const [{ items }] = await reader.predict(await blobOf(picture), { text_det_box_thresh: 0.45 })
    return items.map(({ text, score, sure, steps, poly }) => ({ text, score, sure, steps, corners: poly.map((p) => (Array.isArray(p) ? p : [p.x, p.y])) }))
  }
  // Not reader.dispose(): that first waits for the page that is being read.
  return { read, stop: () => reader.transportClient.dispose() }
}

// Where each letter is, as a share of its line. The reader makes a short line 320
// wide for 48 high, with nothing at its end.
function sharesOf({ text, steps, corners: [a, b, , d] }) {
  const shape = Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.hypot(d[0] - a[0], d[1] - a[1])
  const wide = Math.max(1, 320 / 48 / shape)
  return spread(text, steps).map((step) => step * wide)
}

/** Marks the words that the reader was unsure of, in the photo itself. */
function mark(photo, line) {
  const { words, corners: [a, b, c, d] } = line
  const ink = inkOf(photo)
  const across = Math.hypot(b[0] - a[0], b[1] - a[1])
  const down = Math.hypot(d[0] - a[0], d[1] - a[1])
  if (down >= across * 1.5) return // it was read sideways
  const at = sharesOf(line)
  const half = at.length > 1 ? Math.min(down / across / 2, (at.at(-1) - at[0]) / (at.length - 1) / 2) : down / across / 3
  const on = (p, q, part) => [p[0] + (q[0] - p[0]) * part, p[1] + (q[1] - p[1]) * part]
  for (const { from, to, unsure } of words) {
    if (!unsure) continue
    const [left, right] = [Math.max(0, at[from] - half * 1.3), Math.min(1, (at[to - 1] ?? at.at(-1)) + half * 1.3)]
    const [p, q, r, s] = [on(a, b, left), on(a, b, right), on(d, c, right), on(d, c, left)]
    // The print stays as dark as it was. On a dark page only the line shows.
    ink.globalCompositeOperation = 'multiply'
    ink.fillStyle = '#ffd84d'
    ink.beginPath()
    for (const [x, y] of [p, q, r, s]) ink.lineTo(x, y)
    ink.fill()
    ink.globalCompositeOperation = 'source-over'
    ink.strokeStyle = '#c77700'
    ink.lineWidth = Math.max(1, down / 14)
    ink.beginPath()
    ink.moveTo(...on(p, s, 0.96))
    ink.lineTo(...on(q, r, 0.96))
    ink.stroke()
  }
}

async function lookAgain(read, photo, lines) {
  const fractions = []
  for (const line of lines) {
    if (!maybeAmount(line.text)) continue
    const picture = cut(photo, line.corners, 96, { room: 0.1, longest: 520 })
    const gray = grayOf(picture)
    const found = fractionsIn(gray, picture.width)
    if (found.length) line.seen = 'unclear'
    else if (/\d\/\d/.test(line.text) && isTyped(gray, picture.width, line.text.match(/[\d\s/]+/)[0].replace(/\s/g, '').length)) line.seen = 'typed'
    fractions.push(...found.map((one) => ({ ...one, line, gray, width: picture.width })))
  }
  if (!fractions.length) return
  const said = await read(sheetOf(fractions))
  fractions.forEach(({ line, whole }, i) => {
    if (line.seen !== 'unclear') return
    const text = said
      .filter(({ corners }) => Math.floor(((corners[0][1] + corners[2][1]) / 2 - 40 + (row - digit) / 2) / row) === i)
      .sort((a, b) => a.corners[0][0] - b.corners[0][0])
      .map((item) => item.text)
      .join('')
      .replace(/\s/g, '')
    const [, before, lower] = text.match(/^(\d+)\/(\d)$/) ?? []
    if (before?.length === whole.length + 1 && Number(before.slice(-1)) < Number(lower)) line.seen = { whole: Number(before.slice(0, -1)), upper: Number(before.slice(-1)), lower: Number(lower) }
  })
}

/** The same piece as it was in the photo itself, in the shape of `strip`, so that the page stays still when they trade places. */
function plainOf({ photo, back }, lines, { width, height }) {
  const spots = lines.flatMap(({ corners: [a, b, c, d] }) => [0, 0.25, 0.5, 0.75, 1].flatMap((part) => [[a, b], [d, c]].map(([p, q]) => back([p[0] + (q[0] - p[0]) * part, p[1] + (q[1] - p[1]) * part]))))
  const [xs, ys] = [0, 1].map((i) => spots.map((spot) => spot[i]))
  const edge = lines[0].tall * 0.2
  const [left, top] = [Math.min(...xs) - edge, Math.min(...ys) - edge]
  const [right, bottom] = [Math.max(...xs) + edge, Math.max(...ys) + edge]
  const part = Math.min(width / (right - left), height / (bottom - top))
  const out = canvas(width, height)
  const ink = inkOf(out)
  ink.fillStyle = '#fff'
  ink.fillRect(0, 0, width, height)
  ink.imageSmoothingQuality = 'high'
  // What is left over shows more of the photo: to the right, or above and below.
  ink.setTransform(part, 0, 0, part, -left * part, height / 2 - ((top + bottom) / 2) * part)
  ink.drawImage(photo, 0, 0)
  return out
}

/** A piece of the photo with these lines, small enough to keep. */
function stripOf(photo, lines) {
  // The lines of a paragraph stay together, as they are on the page.
  const [left, top, right, bottom] = [Math.min, Math.min, Math.max, Math.max].map((most, i) => most(...lines.map(({ box }) => box[i])))
  if (lines.length > 1 && bottom - top < lines.reduce((all, { box }) => all + box[3] - box[1], 0) * 1.8) {
    const edge = lines[0].tall * 0.2
    const [x, y, wide, high] = [left - edge, top - edge, right - left + 2 * edge, bottom - top + 2 * edge]
    const part = Math.min(1, 40 / lines[0].tall, 1000 / wide)
    const out = canvas(wide * part, high * part)
    const ink = inkOf(out)
    ink.fillStyle = '#fff'
    ink.fillRect(0, 0, out.width, out.height)
    ink.imageSmoothingQuality = 'high'
    ink.drawImage(photo, x, y, wide, high, 0, 0, out.width, out.height)
    return out
  }
  // A long line is drawn smaller, not cut off.
  const far = ([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const tall = Math.min(40, ...lines.map(({ corners: [a, b, , d] }) => (980 * far([a, d])) / far([a, b])))
  const pieces = lines.map((line) => cut(photo, line.corners, tall, { room: 0.2, longest: 1000 }))
  const out = canvas(Math.max(...pieces.map((p) => p.width)), pieces.reduce((all, p) => all + p.height, 0))
  const ink = inkOf(out)
  ink.fillStyle = '#fff'
  ink.fillRect(0, 0, out.width, out.height)
  pieces.reduce((top, piece) => (ink.drawImage(piece, 0, top), top + piece.height), 0)
  return out
}

let last = Promise.resolve() // the reading before this one

/** The lines in a photo, for sortPhoto(). `signal` stops it. `blurred` if many are a guess. `piecesOf` gives the pictures of some, by number: `strip` is corrected and marked, `plain` is not.
 * `onStep` is told `{ share, mb }` while the reader downloads, then `{ had }` when reading starts: whether the reader was here already. */
export function readPhoto(file, signal, onStep = () => {}) {
  // One at a time: a reader that is stopped while it loads goes away a little
  // later, and two would need twice the memory.
  const mine = last.then(() => (signal?.throwIfAborted(), readOne(file, signal, onStep)))
  last = mine.catch(() => {})
  return mine
}

const worth = (items) => items.reduce((all, { text, score }) => all + text.length * score, 0)

async function readOne(file, signal, onStep) {
  const image = await createImageBitmap(file).catch(() => {
    throw new Unreadable('This picture could not be opened. Save it as a JPEG or PNG, or take a screenshot of it, and try that one.')
  })
  const upright = sized(image, 12e6)
  image.close()
  onStep({ had: await getReader((share, mb) => onStep({ share, mb }), signal) })
  let photo = flat(upright)
  const { read, stop } = await startReader()
  // Stopped at once, or a second reader would run beside this one.
  signal?.addEventListener('abort', stop)
  try {
    signal?.throwIfAborted()
    let said = await read(sized(photo, 2e6))
    // Slanted wood under a card can look like a bent page. Then flat is worse.
    if (photo !== upright && sureness(said) < 0.92) {
      const plain = await read(sized(upright, 2e6))
      if (worth(plain) > worth(said)) [photo, said] = [upright, plain]
    }
    // A blurred photo reads as nonsense too, so the surest reading counts.
    const first = turnOf(said)
    let best = first % 180 ? 0 : sureness(said)
    for (const way of [first, first === 90 && 270]) {
      if (!way || best > 0.8) continue
      const other = flat(turned(upright, way))
      const again = await read(sized(other, 2e6))
      if (sureness(again) > best) [photo, said, best] = [other, again, sureness(again)]
    }
    const wider = squeezeOf(said.map((line) => ({ text: line.text, places: sharesOf(line).map((at) => line.corners[0][0] + at * (line.corners[1][0] - line.corners[0][0])) })), photo.width * Math.min(1, Math.sqrt(2e6 / (photo.width * photo.height))))
    if (wider) {
      try {
        const other = flat(widened(photo, wider))
        const again = await read(sized(other, 2e6))
        if (worth(again) > worth(said) * 0.99) [photo, said] = [other, again]
      } catch {
        signal?.throwIfAborted() // else there may be too little memory, and the first reading is fine
      }
    }
    const part = Math.max(1, Math.sqrt((photo.width * photo.height) / 2e6))
    const lines = said.map(({ text, corners, sure, steps }) => {
      const at = corners.map(([x, y]) => [x * part, y * part])
      const [xs, ys] = [0, 1].map((i) => at.map((corner) => corner[i]))
      const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
      return { text, words: readWords(text, sure), steps, corners: at, box, cut: box[0] < 4 || box[2] > photo.width - 4, tall: Math.hypot(at[3][0] - at[0][0], at[3][1] - at[0][1]) }
    })
    await lookAgain(read, photo, lines)
    stop() // frees its memory
    // Must come first: what follows draws on the photo.
    const original = originals.get(photo) ?? { photo: copyOf(photo), back: (spot) => spot }
    clear(photo)
    lines.forEach((line) => mark(photo, line))
    return { lines, blurred: sureness(said) < 0.92, piecesOf: (of) => {
      const some = of.map((i) => lines[i])
      const strip = stripOf(photo, some)
      return { strip: addressOf(strip), ...(original.photo && { plain: addressOf(plainOf(original, some, strip)) }) }
    } }
  } finally {
    signal?.removeEventListener('abort', stop)
    stop()
  }
}
