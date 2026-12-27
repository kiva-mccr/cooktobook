// Notes: background.js.md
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

/** Gives up on pages nobody is looking at any more, unless something else is being made too. They never arrive. */
export function stopPages() {
  if (!waiting.size || [...waiting.values()].some(({ message }) => message.task !== 'makePages')) return
  waiting.clear()
  drop()
}

// What these return is described in pdf.js.
export const makePdf = (book, options, onProgress) => ask('makePdf', [book, options], onProgress)
export const makePages = (book, options, quick, onProgress) => ask('makePages', [book, options, quick], onProgress)
export const makePicture = (book, options, onProgress) => ask('makePicture', [book, options], onProgress)
export const familyOf = (files, onProgress) => ask('familyOf', [files], onProgress)
