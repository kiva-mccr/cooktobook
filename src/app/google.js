// Purpose: keeps the recipes in a Google spreadsheet in the user's own Drive.
// What each function must do is in services.js.
//
// Rules and pitfalls:
// - Nothing is loaded from Google until the user opens the page to connect.
// - The client id is public by design. There is no secret, and none may be added.
// - Google signs a page in for about an hour, and only on a tap. So signIn() must
//   run straight from a click, with the script already loaded.
// - The only permission is drive.file: the files this app made.
// - Columns that people added are only written when their rows moved, because a
//   formula or date in them then becomes plain text.
import { keeper } from './remember.js'
import { tabNames, trimmed, widthOf } from './sheet.js'
import { busy, offline, SignedOut, Trouble } from './trouble.js'

const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? ''
const scope = 'https://www.googleapis.com/auth/drive.file'
const kept = keeper('google pass', 'sessionStorage')

let script
function loadGoogle() {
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

function askGoogle({ account, choose }) {
  return new Promise((resolve, reject) => {
    const oauth = globalThis.google?.accounts?.oauth2
    if (!oauth) {
      loadGoogle().catch(() => {})
      throw new Trouble('Google’s sign-in is not loaded yet. Check your connection and try again.')
    }
    oauth.initTokenClient({
      client_id: clientId,
      scope,
      prompt: choose || !account ? 'select_account' : '',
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

async function call({ token }, url, body) {
  let response
  try {
    response = await fetch(url, { headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) }, ...(body && { method: 'POST', body: JSON.stringify(body) }) })
  } catch {
    throw offline('Google')
  }
  if (response.ok) return response.json()
  if (response.status === 401) throw new SignedOut('google')
  const { error } = await response.json().catch(() => ({}))
  const reason = error?.errors?.[0]?.reason ?? error?.status ?? ''
  if (/storageQuota/i.test(reason)) throw new Trouble('Your Google Drive is full. Make some room there, then sync again. Your changes are safe on this device.')
  if (response.status === 429 || response.status >= 500 || /rateLimit|RESOURCE_EXHAUSTED/i.test(reason)) throw busy('Google')
  throw Object.assign(new Trouble(`Google refused this: ${error?.message ?? response.status}`), { status: response.status })
}

const files = 'https://www.googleapis.com/drive/v3/files'
const sheets = 'https://sheets.googleapis.com/v4/spreadsheets'

async function findFile(pass, known) {
  const q = "appProperties has { key='cooktobook' and value='recipes' } and 'me' in owners and trashed = false"
  // The oldest, so that two devices that connect at the same time end up together.
  const { files: found } = await call(pass, `${files}?${new URLSearchParams({ q, orderBy: 'createdTime', fields: 'files(id)' })}`)
  if (found?.length) return found[0].id
  if (known) {
    // A new file may not be in the list yet.
    const file = await call(pass, `${files}/${known}?fields=id,trashed`).catch((error) => {
      if (error.status !== 404) throw error
    })
    if (file && !file.trashed) return known
  }
}
const make = async (pass) => (await call(pass, `${files}?fields=id`, { name: 'CookToBook recipes', mimeType: 'application/vnd.google-apps.spreadsheet', appProperties: { cooktobook: 'recipes' } })).id

async function readTabs(pass, file) {
  const about = async () => (await call(pass, `${sheets}/${file}?fields=sheets.properties`)).sheets.map((sheet) => sheet.properties)
  let tabs = await about()
  const missing = tabNames.filter((name) => !tabs.some(({ title }) => title === name))
  if (missing.length === tabNames.length) {
    const [only, ...rest] = tabs
    const made = rest.length ? tabNames : tabNames.slice(1)
    const look = { gridProperties: { frozenRowCount: 1 } }
    await call(pass, `${sheets}/${file}:batchUpdate`, {
      requests: [
        ...(rest.length ? [] : [{ updateSheetProperties: { properties: { sheetId: only.sheetId, title: tabNames[0], ...look }, fields: 'title,gridProperties.frozenRowCount' } }]),
        ...made.map((title) => ({ addSheet: { properties: { title, ...look } } })),
      ],
    })
    tabs = await about()
  } else if (missing.length) throw new Trouble(`The tab “${missing[0]}” is missing from the spreadsheet. In Google Sheets, use File > Version history to bring it back, then sync again.`)
  const query = new URLSearchParams([...tabNames.map((name) => ['ranges', `'${name}'`]), ['valueRenderOption', 'UNFORMATTED_VALUE'], ['dateTimeRenderOption', 'FORMATTED_STRING']])
  const { valueRanges } = await call(pass, `${sheets}/${file}/values:batchGet?${query}`)
  return { tabs, values: Object.fromEntries(tabNames.map((name, i) => [name, valueRanges[i].values ?? []])) }
}

const cellOf = (value) => (value === '' ? {} : { userEnteredValue: { [`${typeof value === 'boolean' ? 'bool' : typeof value}Value`]: value } })

const extrasOf = (rows, tab) => trimmed(rows.map((row) => row.slice(widthOf(tab))))

// One request, so that it is written whole or not at all. Every tab goes along,
// and `range` clears what is not in `rows`: if another device wrote just now, a
// part of its rows between ours would be worse than none. Typed values, or "1/2"
// would become a date; and no number format, or it would stay one.
async function write(pass, { file, tabs, values }, next) {
  const requests = tabNames.flatMap((name) => {
    const { sheetId, gridProperties } = tabs.find(({ title }) => title === name)
    const [ours, width] = [widthOf(name), Math.max(...next[name].map((row) => row.length))]
    const short = [['ROWS', next[name].length - gridProperties.rowCount], ['COLUMNS', width - gridProperties.columnCount]].filter(([, length]) => length > 0)
    const fill = (from, to, fields) => ({ updateCells: { range: { sheetId, startColumnIndex: from, ...(to < Infinity && { endColumnIndex: to }) }, fields, rows: next[name].map((row) => ({ values: row.slice(from, to).map(cellOf) })) } })
    return [
      ...short.map(([dimension, length]) => ({ appendDimension: { sheetId, dimension, length } })),
      fill(0, ours, 'userEnteredValue,userEnteredFormat.numberFormat'),
      ...(extrasOf(values[name], name) === extrasOf(next[name], name) ? [] : [fill(ours, Infinity, 'userEnteredValue')]),
    ]
  })
  await call(pass, `${sheets}/${file}:batchUpdate`, { requests })
}

export const google = {
  id: 'google',
  name: 'Google Drive',
  company: 'Google',
  ready: Boolean(clientId),
  stays: 'Asks for one tap when you come back after an hour.',
  ...kept,
  pass: () => (kept.pass()?.until > Date.now() ? kept.pass() : null),
  prepare: loadGoogle,
  signIn: askGoogle,
  link: (file) => `https://docs.google.com/spreadsheets/d/${file}/edit`,
  account: async (pass) => (await call(pass, 'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)')).user.emailAddress,
  async read(pass, known) {
    const file = await findFile(pass, known)
    return file ? { file, ...(await readTabs(pass, file)) } : null
  },
  make,
  write,
}
