// Purpose: gets the photo reader onto this device and says how far that is.
//
// Rules and pitfalls:
// - The files are only fetched here, not used. The offline part (the service
//   worker) keeps them, and the reader then finds them there. Without it they
//   would be downloaded twice, so then this does nothing.
// - Files arrive compressed but are counted unpacked, so each file counts for its
//   compressed size: __READER_FILES__, filled in by vite.config.js.
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm?url'
import worker from '../../node_modules/.reader/worker-entry-sure.js?url'
import { keeperReady } from '../book/typesetter.js'

const [det, rec, runner, program] = __READER_FILES__
const files = [
  { url: `${import.meta.env.BASE_URL}reader/det.tar`, ...det },
  { url: `${import.meta.env.BASE_URL}reader/rec.tar`, ...rec },
  { url: wasm, ...runner },
  { url: worker, ...program },
]
const isHere = async ({ url }) => Boolean(await globalThis.caches?.match(url).catch(() => false))

/** Whether all of it was on this device already. `onProgress` gets a share between 0 and 1 of what was missing, and how many megabytes that is. */
export async function getReader(onProgress = () => {}, signal) {
  const here = await Promise.all(files.map(isHere))
  const missing = files.filter((_, i) => !here[i])
  if (!missing.length) return true
  const all = missing.reduce((sum, { weight }) => sum + weight, 0)
  const mb = Math.max(1, Math.round(all / 1e6))
  onProgress(0, mb)
  await keeperReady()
  if (!globalThis.navigator?.serviceWorker?.controller) return false
  let done = 0
  for (const file of missing) {
    const response = await fetch(file.url, { signal })
    if (!response.ok) throw new Error(`Could not download ${file.url} (${response.status}).`)
    let size = 0
    for (const reader = response.body.getReader(); ; ) {
      const { done: end, value } = await reader.read()
      if (end) break
      size += value.length
      onProgress((done + file.weight * Math.min(1, size / file.bytes)) / all, mb)
    }
    done += file.weight
    // It is kept a moment after it has arrived.
    for (let i = 0; i < 30 && !(await isHere(file)); i++) await new Promise((next) => setTimeout(next, 100))
    signal?.throwIfAborted()
  }
  return false
}
