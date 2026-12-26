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
//   we wrote. Each device therefore numbers its writes in "devices". If our last
//   number is not there, our write is gone, and we compare with how it was
//   `before` that write.
import { changesTo, merge, nothingSeen, piecesOf } from './merge.js'
import { readSheet, tabNames, Trouble, writeSheet } from './sheet.js'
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

/** Opens Google's window. Gives { token, until }, or null when it was closed. */
export function askGoogle(account) {
  return new Promise((resolve, reject) => {
    const oauth = globalThis.google?.accounts?.oauth2
    if (!oauth) {
      loadGoogle().catch(() => {})
      throw new Trouble('Google’s sign-in is not loaded yet. Check your connection and try again.')
    }
    oauth.initTokenClient({
      client_id: clientId,
      scope,
      prompt: account ? '' : 'select_account',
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
  const busy = response.status === 429 || response.status >= 500 || /rate|quota/i.test(error?.errors?.[0]?.reason ?? error?.status ?? '')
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

// One request, so that it is written whole or not at all. Every tab goes along,
// and `range` clears what is not in `rows`: if another device wrote just now, a
// part of its rows between ours would be worse than none. Typed values, or "1/2"
// would become a date.
async function writeTabs(token, file, tabs, next) {
  const requests = tabNames.flatMap((name) => {
    const { sheetId, gridProperties } = tabs.find(({ title }) => title === name)
    const width = Math.max(...next[name].map((row) => row.length))
    const short = [['ROWS', next[name].length - gridProperties.rowCount], ['COLUMNS', width - gridProperties.columnCount]].filter(([, length]) => length > 0)
    return [
      ...short.map(([dimension, length]) => ({ appendDimension: { sheetId, dimension, length } })),
      { updateCells: { range: { sheetId }, fields: 'userEnteredValue', rows: next[name].map((row) => ({ values: row.map(cellOf) })) } },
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
  if (drive && drive.account !== user.emailAddress) throw new Trouble(`That is another Google account. This device is connected to ${drive.account}. To switch, disconnect first.`)
  const file = await findFile(token, drive?.file)
  const found = await readTabs(token, file)
  const sheet = readSheet(found.values)

  const own = drive?.file === file ? drive : undefined
  const device = own?.device ?? crypto.randomUUID().slice(0, 8)
  const written = (sheet.devices[device] ?? 0) >= (own?.writes ?? 0)
  const seen = !own || sheet.empty ? null : written ? own.seen : own.before
  const { many, state, count } = merge(mine, sheet, seen, { missing })
  if (many) return { many }

  let writes = own?.writes ?? 0
  let next = writeSheet(state, sheet)
  const write = tabNames.some((name) => trimmed(found.values[name]) !== trimmed(next[name]))
  if (write) {
    writes = Math.max(writes, sheet.devices[device] ?? 0) + 1
    next = writeSheet(state, { ...sheet, devices: { ...sheet.devices, [device]: writes } })
    await writeTabs(token, file, found.tabs, next)
  }

  await inTurn(() =>
    update((latest) => {
      // Disconnected meanwhile, or synced in another tab.
      if (JSON.stringify(latest.drive) !== JSON.stringify(drive)) return {}
      const changes = changesTo(state, mine)
      const [was, now, agreed] = [piecesOf(mine), piecesOf(latest), piecesOf(state)]
      // What was edited while we were busy stays as it is. It is compared with
      // the last sync next time, so that nothing is written over unseen.
      const old = seen ?? nothingSeen
      const edited = (key) => was.text[key] !== now.text[key] || was.places[key] !== now.places[key]
      for (const part of ['text', 'places']) {
        for (const key of new Set([...Object.keys(was.text), ...Object.keys(now.text)])) {
          // What we wrote was the text from here: only the new edit is to come.
          if (!edited(key) || agreed[part][key] === was[part][key]) continue
          if (old[part][key] === undefined) delete agreed[part][key]
          else agreed[part][key] = old[part][key]
        }
      }
      const records = changes.records.filter(({ key }) => !edited(key))
      const gone = changes.gone.filter((key) => !edited(key))
      const same = (part) => JSON.stringify(was[part]) === JSON.stringify(now[part])
      const parts = {}
      if (same('picks') && same('own')) parts.choices = changes.choices
      else Object.assign(agreed, { picks: old.picks, own: old.own })
      if (same('books')) parts.books = changes.books
      else agreed.books = old.books
      if (same('binders')) parts.binders = Object.fromEntries(Object.entries(changes.binders).map(([id, binder]) => [id, { ...binder, made: latest.binders[id]?.made ?? null }]))
      else agreed.binders = old.binders
      return { ...parts, records, gone, drive: { file, account: user.emailAddress, device, writes, seen: agreed, before: write ? old : own?.before ?? old, at: new Date().toISOString() } }
    }),
  )
  return { count }
}
