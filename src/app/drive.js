// Purpose: talks to Google: signing in, and one sync with the spreadsheet in the
// user's own Drive.
//
// Rules and pitfalls:
// - Nothing is loaded from Google until the user opens the Connect page.
// - `clientId` is public by design. There is no secret, and none may be added.
//   Without an id the app shows nothing about Drive.
// - Google signs a page in for about an hour, and only on a tap. So askGoogle()
//   must run straight from a click, with the script already loaded.
// - The only permission is drive.file: the files this app made.
// - Write the spreadsheet first, then the device. The other way round, a failed
//   write would make a second copy of a clash at the next try.
// - Sheets has no lock, so a device that read just before us can write over what
//   we wrote. Each device therefore numbers its writes in "devices", and `log`
//   remembers what was agreed at each. We compare with the number that is in the
//   spreadsheet. It is noted before writing, in case the answer never comes.
// - Columns that people added are only written when their rows moved, because a
//   formula or date in them then becomes plain text.
import { agreedOn, changesTo, merge, nothingSeen, onlyIn, piecesOf } from './merge.js'
import { readSheet, tabNames, Trouble, widthOf, writeSheet } from './sheet.js'
import { load, update } from './store.js'

export const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? ''
const scope = 'https://www.googleapis.com/auth/drive.file'
export const linkToSheet = (file) => `https://docs.google.com/spreadsheets/d/${file}/edit`

export class SignedOut extends Error {}

let script
export function loadGoogle() {
  return (script ??= new Promise((resolve, reject) => {
    const tag = document.createElement('script')
    tag.src = 'https://accounts.google.com/gsi/client'
    tag.onload = resolve
    tag.onerror = () => {
      script = undefined
      tag.remove()
      reject(new Trouble('Google cannot be reached. Check your connection and try again.'))
    }
    document.head.append(tag)
  }))
}

/** Opens Google's window, where `choose` lets the user pick an account. Gives { token, until }, or null when it was closed. */
export function askGoogle(account, { choose = !account } = {}) {
  return new Promise((resolve, reject) => {
    const oauth = globalThis.google?.accounts?.oauth2
    if (!oauth) {
      loadGoogle().catch(() => {})
      throw new Trouble('Google’s sign-in is not loaded yet. Check your connection and try again.')
    }
    oauth.initTokenClient({
      client_id: clientId,
      scope,
      prompt: choose ? 'select_account' : '',
      ...(account && { login_hint: account }),
      callback: (answer) => {
        if (answer.error === 'access_denied') resolve(null)
        else if (answer.error) reject(new Trouble(`Google did not sign you in (${answer.error}). Try again.`))
        else if (!oauth.hasGrantedAllScopes(answer, scope)) reject(new Trouble('CookToBook needs your permission to keep its files in your Drive. Try again and tick that box.'))
        else resolve({ token: answer.access_token, until: Date.now() + (Number(answer.expires_in) - 60) * 1000 })
      },
      error_callback: ({ type }) => (type === 'popup_closed' ? resolve(null) : reject(new Trouble(type === 'popup_failed_to_open' ? 'Your browser blocked Google’s window. Allow pop-ups for this site and try again.' : 'Google did not sign you in. Try again.'))),
    }).requestAccessToken()
  })
}

// Trouble that ends by itself.
const passing = (trouble) => Object.assign(trouble, { passes: true })

async function call(token, url, body) {
  let response
  try {
    response = await fetch(url, { headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) }, ...(body && { method: 'POST', body: JSON.stringify(body) }) })
  } catch {
    throw passing(new Trouble('Google cannot be reached. Your changes are safe on this device. Sync again when you are online.'))
  }
  if (response.ok) return response.json()
  if (response.status === 401) throw new SignedOut()
  const { error } = await response.json().catch(() => ({}))
  const reason = error?.errors?.[0]?.reason ?? error?.status ?? ''
  if (/storageQuota/i.test(reason)) throw new Trouble('Your Google Drive is full. Make some room there, then sync again. Your changes are safe on this device.')
  const busy = response.status === 429 || response.status >= 500 || /rateLimit|RESOURCE_EXHAUSTED/i.test(reason)
  const trouble = new Trouble(busy ? 'Google is busy. Your changes are safe on this device. Try again in a minute.' : `Google refused this: ${error?.message ?? response.status}`)
  trouble.status = response.status
  throw busy ? passing(trouble) : trouble
}

const files = 'https://www.googleapis.com/drive/v3/files'
const sheets = 'https://sheets.googleapis.com/v4/spreadsheets'

async function findFile(token, known) {
  const q = "appProperties has { key='cooktobook' and value='recipes' } and 'me' in owners and trashed = false"
  // The oldest, so that two devices that connect at the same time end up together.
  const { files: found } = await call(token, `${files}?${new URLSearchParams({ q, orderBy: 'createdTime', fields: 'files(id)' })}`)
  if (found?.length) return found[0].id
  if (known) {
    // A new file may not be in the list yet.
    const file = await call(token, `${files}/${known}?fields=id,trashed`).catch((error) => {
      if (error.status !== 404) throw error
    })
    if (file && !file.trashed) return known
  }
  return (await call(token, `${files}?fields=id`, { name: 'CookToBook recipes', mimeType: 'application/vnd.google-apps.spreadsheet', appProperties: { cooktobook: 'recipes' } })).id
}

async function readTabs(token, file) {
  const about = async () => (await call(token, `${sheets}/${file}?fields=sheets.properties`)).sheets.map((sheet) => sheet.properties)
  let tabs = await about()
  const missing = tabNames.filter((name) => !tabs.some(({ title }) => title === name))
  if (missing.length === tabNames.length) {
    const [only, ...rest] = tabs
    const made = rest.length ? tabNames : tabNames.slice(1)
    const look = { gridProperties: { frozenRowCount: 1 } }
    await call(token, `${sheets}/${file}:batchUpdate`, {
      requests: [
        ...(rest.length ? [] : [{ updateSheetProperties: { properties: { sheetId: only.sheetId, title: tabNames[0], ...look }, fields: 'title,gridProperties.frozenRowCount' } }]),
        ...made.map((title) => ({ addSheet: { properties: { title, ...look } } })),
      ],
    })
    tabs = await about()
  } else if (missing.length) throw new Trouble(`The tab “${missing[0]}” is missing from the spreadsheet. In Google Sheets, use File > Version history to bring it back, then sync again.`)
  const query = new URLSearchParams([...tabNames.map((name) => ['ranges', `'${name}'`]), ['valueRenderOption', 'UNFORMATTED_VALUE'], ['dateTimeRenderOption', 'FORMATTED_STRING']])
  const { valueRanges } = await call(token, `${sheets}/${file}/values:batchGet?${query}`)
  return { tabs, values: Object.fromEntries(tabNames.map((name, i) => [name, valueRanges[i].values ?? []])) }
}

const trimmed = (rows) => {
  const lines = rows.map((row) => row.slice(0, row.findLastIndex((cell) => cell !== '' && cell !== null) + 1).map((cell) => (typeof cell === 'number' ? Number(cell.toPrecision(12)) : cell)))
  return JSON.stringify(lines.slice(0, lines.findLastIndex((row) => row.length) + 1))
}

const cellOf = (value) => (value === '' ? {} : { userEnteredValue: { [`${typeof value === 'boolean' ? 'bool' : typeof value}Value`]: value } })

const extrasOf = (rows, tab) => trimmed(rows.map((row) => row.slice(widthOf(tab))))

// One request, so that it is written whole or not at all. Every tab goes along,
// and `range` clears what is not in `rows`: if another device wrote just now, a
// part of its rows between ours would be worse than none. Typed values, or "1/2"
// would become a date; and no number format, or it would stay one.
async function writeTabs(token, file, { tabs, values }, next) {
  const requests = tabNames.flatMap((name) => {
    const { sheetId, gridProperties } = tabs.find(({ title }) => title === name)
    const [ours, width] = [widthOf(name), Math.max(...next[name].map((row) => row.length))]
    const short = [['ROWS', next[name].length - gridProperties.rowCount], ['COLUMNS', width - gridProperties.columnCount]].filter(([, length]) => length > 0)
    const write = (from, to, fields) => ({ updateCells: { range: { sheetId, startColumnIndex: from, ...(to < Infinity && { endColumnIndex: to }) }, fields, rows: next[name].map((row) => ({ values: row.slice(from, to).map(cellOf) })) } })
    return [
      ...short.map(([dimension, length]) => ({ appendDimension: { sheetId, dimension, length } })),
      write(0, ours, 'userEnteredValue,userEnteredFormat.numberFormat'),
      ...(extrasOf(values[name], name) === extrasOf(next[name], name) ? [] : [write(ours, Infinity, 'userEnteredValue')]),
    ]
  })
  await call(token, `${sheets}/${file}:batchUpdate`, { requests })
}

/**
 * One sync. Returns { count }, or { many } when merge() wants to ask first.
 * `inTurn` runs the part that saves on the device.
 */
export async function syncOnce(token, { missing, inTurn = (work) => work() } = {}) {
  const mine = await load()
  const { drive } = mine
  const { user } = await call(token, 'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)')
  if (drive && drive.account !== user.emailAddress) throw Object.assign(new Trouble(`That is another Google account. This device is connected to ${drive.account}. Tap Sync to choose that one, or disconnect first to switch.`), { otherAccount: true })
  const file = await findFile(token, drive?.file)
  const found = await readTabs(token, file)
  const sheet = readSheet(found.values)

  const own = drive?.file === file ? drive : undefined
  const device = drive?.device ?? crypto.randomUUID().slice(0, 8)
  const number = sheet.devices[device] ?? 0
  let seen = null
  if (own && !sheet.empty) seen = number === own.writes ? own.seen : own.log.find((entry) => entry.number === number)?.seen ?? null
  // Another file, or an emptied one: what is not in it was not deleted.
  else if (drive) seen = onlyIn(sheet, drive.seen)
  const { many, state, count } = merge(mine, sheet, seen, { missing })
  if (many) return { many }

  const old = seen ?? nothingSeen
  const kept = { file, account: user.emailAddress, device, unread: sheet.unread.map(({ key }) => key) }
  // Synced in another tab, disconnected or connected again.
  let known = drive
  const changed = (latest) => JSON.stringify(latest.drive) !== JSON.stringify(known)
  let [writes, log] = [own?.writes ?? number, own?.log ?? []]
  let next = writeSheet(state, sheet)
  if (tabNames.some((name) => trimmed(found.values[name]) !== trimmed(next[name]))) {
    const last = Math.max(writes, number, ...log.map((entry) => entry.number)) + 1
    log = [...log, { number: last, seen: agreedOn(state, [mine], old) }].slice(-10)
    let busy = false
    // At a first meeting nothing is noted: "connected" must not come too soon.
    if (own) {
      await update((latest) => {
        busy = changed(latest)
        return busy ? {} : { drive: { ...drive, log } }
      })
      known = { ...drive, log }
    }
    if (busy) return { count: { ...count, added: 0, updated: 0, removed: 0, both: [] } }
    next = writeSheet(state, { ...sheet, devices: { ...sheet.devices, [device]: last } })
    await writeTabs(token, file, found, next)
    writes = last
  }

  await inTurn(() =>
    update((latest) => {
      if (changed(latest)) return {}
      // What was edited while we were busy stays as it is, and goes along next time.
      const { records, gone, choices, books, binders } = changesTo(state, mine)
      const [was, now] = [piecesOf(mine), piecesOf(latest)]
      const same = (...parts) => parts.every((part) => JSON.stringify(was[part]) === JSON.stringify(now[part]))
      const untouched = (key) => was.text[key] === now.text[key] && was.places[key] === now.places[key]
      const changes = {
        records: records.filter(({ key }) => untouched(key)),
        gone: gone.filter(untouched),
        ...(same('picks', 'brands', 'own') && { choices }),
        ...(same('books') && { books }),
        binders: same('binders') ? Object.fromEntries(Object.entries(binders).map(([id, binder]) => [id, binder && { ...binder, made: latest.binders[id]?.made ?? null }])) : {},
      }
      const put = new Set([...changes.gone, ...changes.records.map(({ key }) => key)])
      const after = {
        records: [...latest.records.filter(({ key }) => !put.has(key)), ...changes.records],
        choices: changes.choices ?? latest.choices,
        books: changes.books ?? latest.books,
        binders: { ...latest.binders, ...changes.binders },
      }
      const seenNow = agreedOn(state, [mine, after], old)
      for (const { key } of sheet.unread) for (const part of ['text', 'places']) old[part][key] === undefined ? delete seenNow[part][key] : (seenNow[part][key] = old[part][key])
      return { ...changes, drive: { ...kept, writes, seen: seenNow, log: log.map((entry) => (entry.number === writes ? { ...entry, seen: seenNow } : entry)), at: new Date().toISOString() } }
    }),
  )
  return { count }
}
