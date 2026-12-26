// Purpose: keeps font files that people add for their own styles, on the device.
//
// Rules and pitfalls:
// - A file is kept under the hash of its bytes, so the same file is never kept
//   twice and a style always gets the exact font it was made with.
// - They have a database of their own. store.js reads all its settings at every
//   save, and fonts are large.
// - Files stay until `keepFonts` is told which are still used.
import { openDB } from 'idb'

/** Its message is for the person, as it is. */
export class FontProblem extends Error {}

let opening
const open = () =>
  (opening ??= openDB('cooktobook-fonts', 1, { upgrade: (db) => db.createObjectStore('fonts') }).catch((error) => {
    opening = undefined
    throw error
  }))

export const hashOf = async (bytes) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((n) => n.toString(16).padStart(2, '0')).join('')
/** Keeps a file and returns its hash. */
export async function addFont(bytes) {
  const hash = await hashOf(bytes)
  await (await open()).put('fonts', bytes, hash)
  return hash
}
export const readFont = async (hash) => (await open()).get('fonts', hash)

/** Whether one file holds several weights: it then has a table called "fvar". */
export function isVariable(bytes) {
  const count = (bytes[4] << 8) | bytes[5]
  return Array.from({ length: count }, (_, i) => String.fromCharCode(...bytes.subarray(12 + i * 16, 16 + i * 16))).includes('fvar')
}

/** All files as base64, by hash, for a backup. */
export async function fontsAsText() {
  const db = await open()
  const text = (bytes) => {
    let all = ''
    for (let at = 0; at < bytes.length; at += 30000) all += String.fromCharCode(...bytes.subarray(at, at + 30000))
    return btoa(all)
  }
  const texts = {}
  for (const hash of await db.getAllKeys('fonts')) texts[hash] = text(await db.get('fonts', hash))
  return texts
}
export const addFontText = (text) => addFont(Uint8Array.from(atob(text), (sign) => sign.charCodeAt(0)))

/** Removes every file whose hash is not in the list. */
export async function keepFonts(hashes) {
  const db = await open()
  for (const hash of await db.getAllKeys('fonts')) if (!hashes.includes(hash)) await db.delete('fonts', hash)
}
