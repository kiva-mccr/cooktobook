// Purpose: asks the background worker for PDFs and pages, so the screen never
// freezes meanwhile. The app goes through here, never straight to pdf.js.
//
// Rules and pitfalls:
// - There is one worker, because each holds the whole typesetter in memory. It
//   does one thing after the other.
// - After a failure the worker is thrown away, and the next request starts a new
//   one: what broke may have broken the typesetter too. A font problem is only
//   about that font, so it stays.
// - An error loses its class on the way here, so a FontProblem is made again.
// - The wait for the offline part is here, because a worker cannot see it, and is
//   only covered by it when it starts later.
import { FontProblem } from './own-fonts.js'
import { keeperReady } from './typesetter.js'

let worker
const waiting = new Map()

function stop(why) {
  worker?.terminate()
  worker = undefined
  for (const { failed } of waiting.values()) failed(new Error(why))
  waiting.clear()
}

function start() {
  const made = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
  made.onmessage = ({ data: { id, share, result, wrong, font } }) => {
    const asked = waiting.get(id)
    if (!asked) return
    if (share !== undefined) return asked.onProgress?.(share)
    if (wrong !== undefined && !font) return stop(wrong)
    waiting.delete(id)
    if (font) asked.failed(new FontProblem(wrong))
    else asked.done(result)
  }
  made.onerror = (event) => made === worker && stop(event.message || 'The background worker stopped.')
  return made
}

let count = 0
async function ask(task, args, onProgress) {
  await keeperReady()
  worker ??= start()
  const id = ++count
  return new Promise((done, failed) => {
    waiting.set(id, { done, failed, onProgress })
    worker.postMessage({ id, task, args })
  })
}

// What these return is described in pdf.js.
export const makePdf = (book, options, onProgress) => ask('makePdf', [book, options], onProgress)
export const makePages = (book, options, onProgress) => ask('makePages', [book, options], onProgress)
export const makePicture = (book, options, onProgress) => ask('makePicture', [book, options], onProgress)
export const familyOf = (files, onProgress) => ask('familyOf', [files], onProgress)
