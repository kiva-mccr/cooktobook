// Purpose: downloads Typst (the typesetting tool) and says how far it is.
//
// Rules and pitfalls:
// - The site sends the file compressed, about 11 MB, but the browser counts it
//   unpacked. So progress is a share of the whole, never megabytes.
// - __TYPST_BYTES__ is filled in by vite.config.js.
import wasm from '@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm?url'

export async function download(url, onBytes = () => {}) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Could not download ${url} (${response.status}).`)
  if (!response.body) return new Uint8Array(await response.arrayBuffer())
  const parts = []
  let size = 0
  for (const reader = response.body.getReader(); ; ) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    size += value.length
    onBytes(size)
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer())
}

/** `onProgress` gets a share between 0 and 1. */
export const downloadTypst = (onProgress = () => {}) => download(wasm, (bytes) => onProgress(Math.min(1, bytes / __TYPST_BYTES__)))

/** Whether it is already on this device. */
export const haveTypst = async () => Boolean(await globalThis.caches?.match(wasm).catch(() => false))
