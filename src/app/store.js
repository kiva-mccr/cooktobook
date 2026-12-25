// Purpose: keeps recipes and the user's picked matches on the device.
//
// Rules and pitfalls:
// - One record per recipe: { key, changed, books, book }, where `book` is the
//   four lists of recipe.js holding just that recipe, and `books` is explained
//   in books.js. `key` never changes and is
//   unlike any other, also on other devices; the recipe id is only a readable
//   name and two devices may both have a "banana-bread".
// - Everything that belongs together is written in one transaction.
// - `settings` holds the picked matches ("choices"), the list of books ("books":
//   { id, name, changed }) and what is in each book's printed binder (see
//   binder.js). The first book's binder is "binder", another's is "binder <id>".
//   All are missing until there is something to keep.
// - Raise the version number of openDB when the shape changes, and convert what
//   people have saved.
import { openDB } from 'idb'
import { noChoices } from '../engine/check.js'
import { first, usualName } from './books.js'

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

const binderName = (id) => (id === first ? 'binder' : `binder ${id}`)

const channel = globalThis.BroadcastChannel && new BroadcastChannel('cooktobook')
/** Calls back when another tab saved something. Returns a function to stop. */
export function onOtherTab(callback) {
  channel?.addEventListener('message', callback)
  return () => channel?.removeEventListener('message', callback)
}

export async function load() {
  const db = await open()
  const tx = db.transaction(['recipes', 'settings'])
  const settings = tx.objectStore('settings')
  const [records, names, values] = await Promise.all([tx.objectStore('recipes').getAll(), settings.getAllKeys(), settings.getAll()])
  const binders = {}
  names.forEach((name, i) => {
    const [kind, id = first] = name.split(' ')
    if (kind === 'binder') binders[id] = values[i]
  })
  const setting = (name) => values[names.indexOf(name)]
  return { records, choices: setting('choices') ?? noChoices, books: setting('books') ?? [onlyBook()], binders }
}

// Until the list of books is saved, the only book is called what it was last
// printed as.
function onlyBook() {
  let name
  try {
    name = JSON.parse(localStorage.getItem('book')).title.trim()
  } catch {}
  return { id: first, name: name || usualName, changed: new Date(0).toISOString() }
}

/**
 * Saves records, removes the keys in `gone`, and saves `choices`, `books` and
 * `binders` (by book id) if given. A binder of null is removed.
 */
export async function save({ records = [], gone = [], choices, books, binders = {} }) {
  const db = await open()
  const tx = db.transaction(['recipes', 'settings'], 'readwrite')
  const recipes = tx.objectStore('recipes')
  const work = [...records.map((record) => recipes.put(record)), ...gone.map((key) => recipes.delete(key))]
  const settings = tx.objectStore('settings')
  if (choices) work.push(settings.put(choices, 'choices'))
  if (books) work.push(settings.put(books, 'books'))
  for (const [id, binder] of Object.entries(binders)) {
    work.push(binder ? settings.put(binder, binderName(id)) : settings.delete(binderName(id)))
  }
  await Promise.all([...work, tx.done])
  channel?.postMessage('saved')
  // Asks the browser not to clear this data by itself. It may say no.
  navigator.storage?.persist?.().catch(() => {})
}

export const newRecord = (book, books = [first]) => ({ key: crypto.randomUUID(), changed: new Date().toISOString(), books, book })
export const changedRecord = (record, book) => ({ ...record, changed: new Date().toISOString(), book })

/** These recipes as one book. */
export function wholeBook(records) {
  const all = { recipes: [], ingredients: [], steps: [], notes: [] }
  for (const { book } of records) for (const list in all) all[list].push(...book[list])
  return all
}

/**
 * Changes what is known about one binder, and returns what it was. Reads and
 * writes in one transaction, so that two changes at once cannot undo each other.
 */
export async function changeBinder(id, change) {
  const tx = (await open()).transaction('settings', 'readwrite')
  const was = await tx.store.get(binderName(id))
  await Promise.all([tx.store.put(change(was), binderName(id)), tx.done])
  channel?.postMessage('saved')
  return was
}
