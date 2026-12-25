// Purpose: keeps recipes and the user's picked matches on the device.
//
// Rules and pitfalls:
// - One record per recipe: { key, changed, book }, where `book` is the four
//   lists of recipe.js holding just that recipe. `key` never changes and is
//   unlike any other, also on other devices; the recipe id is only a readable
//   name and two devices may both have a "banana-bread".
// - Everything that belongs together is written in one transaction.
// - `settings` holds the picked matches ("choices") and what is in the printed
//   binder ("binder", see binder.js), which is missing until there is one.
// - Raise the version number of openDB when the shape changes, and convert what
//   people have saved.
import { openDB } from 'idb'
import { noChoices } from '../engine/check.js'

let opening
const open = () =>
  (opening ??= openDB('cooktobook', 1, {
    upgrade(db) {
      db.createObjectStore('recipes', { keyPath: 'key' })
      db.createObjectStore('settings')
    },
  }).catch((error) => {
    opening = undefined
    throw error
  }))

const channel = globalThis.BroadcastChannel && new BroadcastChannel('cooktobook')
/** Calls back when another tab saved something. Returns a function to stop. */
export function onOtherTab(callback) {
  channel?.addEventListener('message', callback)
  return () => channel?.removeEventListener('message', callback)
}

export async function load() {
  const db = await open()
  const [records, choices, binder] = await Promise.all([db.getAll('recipes'), db.get('settings', 'choices'), db.get('settings', 'binder')])
  return { records, choices: choices ?? noChoices, binder }
}

/**
 * Saves records, removes the keys in `gone`, and saves `choices` and `binder` if
 * given. A binder of null is removed.
 */
export async function save({ records = [], gone = [], choices, binder }) {
  const db = await open()
  const tx = db.transaction(['recipes', 'settings'], 'readwrite')
  const recipes = tx.objectStore('recipes')
  const work = [...records.map((record) => recipes.put(record)), ...gone.map((key) => recipes.delete(key))]
  if (choices) work.push(tx.objectStore('settings').put(choices, 'choices'))
  if (binder) work.push(tx.objectStore('settings').put(binder, 'binder'))
  if (binder === null) work.push(tx.objectStore('settings').delete('binder'))
  await Promise.all([...work, tx.done])
  channel?.postMessage('saved')
  // Asks the browser not to clear this data by itself. It may say no.
  navigator.storage?.persist?.().catch(() => {})
}

export const newRecord = (book) => ({ key: crypto.randomUUID(), changed: new Date().toISOString(), book })
export const changedRecord = (record, book) => ({ ...record, changed: new Date().toISOString(), book })

/** All recipes as one book. */
export function wholeBook(records) {
  const all = { recipes: [], ingredients: [], steps: [], notes: [] }
  for (const { book } of records) for (const list in all) all[list].push(...book[list])
  return all
}
