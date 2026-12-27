// Notes: database.js.md
import { openDB } from 'idb'

/** A function that opens a store of the browser, once. After a failure the next call tries again. */
export function opener(name, upgrade) {
  let opening
  return () =>
    (opening ??= openDB(name, 1, { upgrade }).catch((error) => {
      opening = undefined
      throw error
    }))
}
