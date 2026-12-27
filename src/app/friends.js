// Notes: friends.js.md
import { opener } from '../database.js'
import * as v from 'valibot'
import { slug } from '../engine/recipe.js'
import { idOf, isIn, titleOf } from './books.js'
import { brokenLink, fromPlain, toPlain } from './share.js'
import { load, update } from './store.js'
import { Trouble } from './trouble.js'

const version = 1
const most = { signs: 10_000_000, recipes: 5000 }

/** The address of a file as it is in a friends link, or null. No sign in it is changed by messaging apps. */
export function tokenOf(url) {
  const { hostname, pathname, searchParams } = new URL(url)
  const [, id, name] = /^\/scl\/fi\/([\w-]+)\/([\w.-]+)$/.exec(pathname) ?? []
  const key = searchParams.get('rlkey')
  return hostname === 'www.dropbox.com' && id && /^[\w-]+$/.test(key ?? '') ? `dropbox.${id}.${name}.${key}` : null
}
/** Where the file can be read without an account, or null. */
export function addressOf(token) {
  const [, id, name, key] = /^dropbox\.([\w-]+)\.([\w.-]+)\.([\w-]+)$/.exec(token) ?? []
  return id ? `https://dl.dropboxusercontent.com/scl/fi/${id}/${name}?rlkey=${key}&dl=1` : null
}
/** Without the full stop or bracket that a message put behind the link. */
export const tidyToken = (token) => token.replace(/[^\w-]+$/, '')

const filled = v.pipe(v.string(), v.nonEmpty())
const Share = v.object({
  file: filled,
  url: v.pipe(
    v.string(),
    v.check((url) => URL.canParse(url) && tokenOf(url) !== null),
  ),
  by: v.string(),
  stories: v.boolean(),
})
/** One of my shared books, always with its parts in the same order. Throws when it is not one. */
export const readShare = (share) => v.parse(Share, share)

export function makeFile(name, records, { by, stories }) {
  const sorted = records.map((r) => [`${titleOf(r)} ${idOf(r)}`, r]).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return JSON.stringify({
    app: 'CookToBook',
    kind: 'shared book',
    version,
    name,
    by,
    recipes: sorted.map(([, r]) => ({ changed: r.changed, ...toPlain(r.book, { stories }) })),
  })
}

const File = v.object({
  app: v.literal('CookToBook'),
  kind: v.literal('shared book'),
  version: v.number(),
  name: v.pipe(v.string(), v.maxLength(500)),
  by: v.pipe(v.string(), v.maxLength(500)),
  recipes: v.pipe(v.array(v.any()), v.maxLength(most.recipes)),
})
/** { name, by, recipes: [{ id, title, changed, plain, book }], unread }, the recipe changed last first. */
export function readFile(text) {
  let data
  try {
    data = JSON.parse(text)
  } catch {}
  if (data?.app === 'CookToBook' && data.version > version)
    throw new Error('This book was shared by a newer CookToBook. Reload the page and try again.')
  const { success, output } = v.safeParse(File, data)
  if (!success) throw new Error('This is not a shared book, or it is damaged. Ask your friend for the link again.')
  const met = {} // Each recipe is a book of its own, so only the ids that addresses use must differ.
  const recipes = output.recipes.flatMap((one) => {
    try {
      const { changed, ...plain } = one
      const book = fromPlain(plain)
      const { id, title } = book.recipes[0]
      met[id] = (met[id] ?? 0) + 1
      return [{ id: met[id] > 1 ? `${id}.${met[id]}` : id, title, changed: Date.parse(changed) || 0, plain, book }]
    } catch {
      return []
    }
  })
  return {
    name: output.name,
    by: output.by,
    recipes: recipes.sort((a, b) => b.changed - a.changed),
    unread: output.recipes.length - recipes.length,
  }
}

const open = opener('cooktobook-friends', (db) => db.createObjectStore('books'))
/** The book as it was last time, or null. */
export async function lastSeen(token) {
  try {
    return readFile(await (await open()).get('books', token))
  } catch {
    return null
  }
}
/** Removes the books that are no longer among the friends. */
export async function tidy(tokens) {
  const db = await open()
  for (const token of await db.getAllKeys('books')) if (!tokens.includes(token)) await db.delete('books', token)
}

/** The book as it is now. */
export async function look(token) {
  const address = addressOf(token)
  if (!address) throw new Error(brokenLink)
  const away = () => {
    throw new Error('This book cannot be reached now. Try again when you are online.')
  }
  const response = await fetch(address, { cache: 'no-cache', referrerPolicy: 'no-referrer' }).catch(away)
  if ([403, 404, 409, 410].includes(response.status))
    throw new Error('This link does not work any more. Your friend may have turned it off.')
  if (!response.ok) away()
  const text = response.headers.get('content-length') > most.signs ? null : await response.text().catch(away)
  if (text === null || text.length > most.signs) throw new Error('This book is too large to open.')
  const book = readFile(text)
  await open()
    .then((db) => db.put('books', text, token))
    .catch(() => {}) // Then it only opens online.
  return book
}

/** Makes a link for one of my books. */
export async function startShare(service, pass, id, { by, stories }) {
  const { records, books, shares } = await load()
  const book = books.find((b) => b.id === id)
  if (!book || shares[id]) return
  const text = makeFile(
    book.name,
    records.filter((r) => isIn(r, id)),
    { by, stories },
  )
  // The name is seen in the user's storage and in the link.
  const name = `${
    slug(book.name)
      .replace(/[^a-z\d-]/g, '')
      .slice(0, 40) || 'book'
  }-${crypto.randomUUID().slice(0, 8)}`
  const { file, url } = await service.sharing.make(pass, name, text)
  if (!tokenOf(url)) {
    await service.sharing.stop(pass, { file, url })
    throw new Trouble(`${service.name} gave a kind of link that CookToBook does not know, so nothing is shared.`)
  }
  const share = readShare({ file, url, by, stories })
  await update((latest) => ({ shares: { ...latest.shares, [id]: share } }))
}

/** Turns a link off. */
export async function stopShare(service, pass, id) {
  const share = (await load()).shares[id]
  if (!share) return
  await service.sharing.stop(pass, share)
  await drop(id, share)
}
const drop = (id, { file }) =>
  update(({ shares }) => {
    const { [id]: share, ...rest } = shares
    return share?.file === file ? { shares: rest } : {}
  })

/**
 * Makes the shared files what they should be, after a sync. Returns the names of
 * books whose file is gone, so that their link no longer works. `unsure`: the
 * spreadsheet has a share that cannot be read, so no file may be called unused.
 */
export async function publish(service, pass, { unsure } = {}) {
  const files = await service.sharing.list(pass)
  const { records, books, shares } = await load()
  const gone = []
  for (const [id, share] of Object.entries(shares)) {
    const book = books.find((b) => b.id === id)
    if (!book) {
      await stopShare(service, pass, id)
      continue
    }
    const text = makeFile(
      book.name,
      records.filter((r) => isIn(r, id)),
      share,
    )
    const hash = files.find(({ file }) => file === share.file)?.hash
    if (hash && hash === (await service.sharing.hash(text))) continue
    if (await service.sharing.write(pass, share.file, text)) continue
    gone.push(book.name)
    await drop(id, share)
  }
  const used = new Set(Object.values(shares).map(({ file }) => file))
  for (const { file, name, at } of unsure ? [] : files) {
    if (!used.has(file) && /-[\da-f]{8}\.json$/.test(name) && Date.now() - Date.parse(at) > 3600000)
      await service.sharing.stop(pass, { file })
  }
  return gone
}
