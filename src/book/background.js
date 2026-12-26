// Purpose: asks the background worker for PDFs and pages, so the screen never
// freezes meanwhile. The app goes through here, never straight to pdf.js.
//
// Rules and pitfalls:
// - There is one worker, because each holds the whole typesetter in memory. It
//   does one thing after the other.
// - Typst keeps what it made and never gives memory back: a book of 120 recipes
//   takes about 300 MB more each time it is made again, up to a crash at 4 GB. So
//   a worker that has grown too far is replaced, but only between requests. Pages
//   are made again and again, so there the limit is low. A PDF is mostly made
//   right after its pages, and is only quick in the same worker.
// - After a failure the worker is thrown away too, because what broke may have
//   broken the typesetter. Only that request fails, the others start again in a
//   new worker. A font problem is only about that font, so there the worker stays.
// - An error loses its class on the way here, so a FontProblem is made again.
// - The wait for the offline part is here, because a worker cannot see it, and is
//   only covered by it when it starts later.
import { FontProblem } from './own-fonts.js'
import { keeperReady } from './typesetter.js'

const limits = { makePages: 300e6 } // bytes
const limit = 1500e6

let worker
let size = 0
const waiting = new Map()

function drop() {
  worker?.terminate()
  worker = undefined
  size = 0
}

function start() {
  const made = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
  made.onmessage = ({ data: { id, share, result, wrong, font, size: used } }) => {
    const asked = waiting.get(id)
    if (made !== worker || !asked) return
    if (share !== undefined) return asked.onProgress?.(share)
    waiting.delete(id)
    if (wrong === undefined) {
      size = used
      return asked.done(result)
    }
    asked.failed(font ? new FontProblem(wrong) : new Error(wrong))
    if (font) return
    drop()
    if (!waiting.size) return
    worker = start()
    for (const { message } of waiting.values()) worker.postMessage(message)
  }
  // The worker itself is gone, so it is not known which request did it.
  made.onerror = (event) => {
    if (made !== worker) return
    drop()
    for (const { failed } of waiting.values()) failed(new Error(event.message || 'The background worker stopped.'))
    waiting.clear()
  }
  return made
}

let count = 0
async function ask(task, args, onProgress) {
  if (!worker) await keeperReady()
  if (!waiting.size && size > (limits[task] ?? limit)) drop()
  worker ??= start()
  const message = { id: ++count, task, args }
  return new Promise((done, failed) => {
    waiting.set(message.id, { done, failed, onProgress, message })
    worker.postMessage(message)
  })
}

// What these return is described in pdf.js.
export const makePdf = (book, options, onProgress) => ask('makePdf', [book, options], onProgress)
export const makePages = (book, options, onProgress) => ask('makePages', [book, options], onProgress)
export const makePicture = (book, options, onProgress) => ask('makePicture', [book, options], onProgress)
export const familyOf = (files, onProgress) => ask('familyOf', [files], onProgress)
