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
//   "styles" are the book styles people made (src/book/style.js); their font
//   files are in src/book/own-fonts.js. "wears" says which style each book is
//   printed in, as { [book id]: name or id of the style }.
//   "friends" are the addresses of friends' books, as { [token]: true }, and
//   "shares" my books that friends can see, by book id (see friends.js).
//   All are missing until there is something to keep. "drive" is what
//   exchange.js remembers, and is gone when no online storage is connected.
// - A save that depends on what is saved goes through update(), which reads and
//   writes in one transaction.
// - Raise the version number of openDB when the shape changes, and convert what
//   people have saved.
import { openDB } from 'idb'
import { noChoices } from '../engine/check.js'
import { all, first, usualName } from './books.js'
import { usualStyle } from '../book/style.js'
import { linksInside } from './links.js'
import { recall } from './remember.js'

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

async function read(tx) {
  const settings = tx.objectStore('settings')
  const [records, names, values] = await Promise.all([tx.objectStore('recipes').getAll(), settings.getAllKeys(), settings.getAll()])
  const binders = {}
  names.forEach((name, i) => {
    const [kind, id = first] = name.split(' ')
    if (kind === 'binder') binders[id] = values[i]
  })
  const setting = (name) => values[names.indexOf(name)]
  const drive = setting('drive')
  const books = setting('books') ?? [onlyBook()]
  return { records, choices: setting('choices') ?? noChoices, books, styles: setting('styles') ?? [], wears: setting('wears') ?? wornBefore(books), friends: setting('friends') ?? {}, shares: setting('shares') ?? {}, binders, ...(drive && { drive }) }
}
export const load = async () => read((await open()).transaction(['recipes', 'settings']))

// Until the list of books is saved, the only book is called what it was last
// printed as.
function onlyBook() {
  return { id: first, name: recall('book')?.title?.trim() || usualName, changed: new Date(0).toISOString() }
}

// Before it was kept here, the browser only remembered the style with the other
// choices for printing (see book.jsx). The usual style may not have been chosen.
function wornBefore(books) {
  const wears = {}
  for (const { id } of [...books, all]) {
    const style = recall(id === first ? 'book' : `book ${id}`)?.style
    const name = style?.id ?? style
    if (typeof name === 'string' && name !== usualStyle) wears[id] = name
  }
  return wears
}

/**
 * Saves records, removes the keys in `gone`, and saves `choices`, `books`, `styles`,
 * `wears`, `friends`, `shares`, `drive` and `binders` (by book id) if given. A binder or drive of null is
 * removed.
 */
export const save = (changes) => update(() => changes)

/** Saves what `change` returns for what is saved now. It must not wait for anything. */
export async function update(change) {
  const db = await open()
  const tx = db.transaction(['recipes', 'settings'], 'readwrite')
  // Without a reader, nothing has to be read first.
  const { records = [], gone = [], choices, books, styles, wears, friends, shares, binders = {}, drive } = change(change.length ? await read(tx) : undefined)
  const recipes = tx.objectStore('recipes')
  const work = [...records.map((record) => recipes.put(record)), ...gone.map((key) => recipes.delete(key))]
  const settings = tx.objectStore('settings')
  if (choices) work.push(settings.put(choices, 'choices'))
  if (books) work.push(settings.put(books, 'books'))
  if (styles) work.push(settings.put(styles, 'styles'))
  if (wears) work.push(settings.put(wears, 'wears'))
  if (friends) work.push(settings.put(friends, 'friends'))
  if (shares) work.push(settings.put(shares, 'shares'))
  if (drive !== undefined) work.push(drive ? settings.put(drive, 'drive') : settings.delete('drive'))
  for (const [id, binder] of Object.entries(binders)) {
    const name = id === first ? 'binder' : `binder ${id}`
    work.push(binder ? settings.put(binder, name) : settings.delete(name))
  }
  await Promise.all([...work, tx.done])
  channel?.postMessage('saved')
  // Asks the browser not to clear this data by itself. It may say no.
  navigator.storage?.persist?.().catch(() => {})
}

export const newRecord = (book, books = [first]) => ({ key: crypto.randomUUID(), changed: new Date().toISOString(), books, book })
export const changedRecord = (record, book) => ({ ...record, changed: new Date().toISOString(), book })

/** These recipes as one book. A link to another of them says its id in `to`. */
export function wholeBook(records) {
  const all = { recipes: [], ingredients: [], steps: [], notes: [] }
  for (const { book } of records) for (const list in all) all[list].push(...book[list])
  all.ingredients = all.ingredients.map(linksInside(records))
  return all
}
