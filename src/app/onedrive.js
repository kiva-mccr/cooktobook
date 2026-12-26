// Purpose: keeps the recipes in an Excel file in the user's own OneDrive. What
// each function must do is in services.js.
//
// Rules and pitfalls:
// - The client id is public by design. There is no secret, and none may be added.
// - Only personal Microsoft accounts. For one of work or school, an administrator
//   often has to allow each app first.
// - Microsoft lets a web page in for 24 hours, counted from the sign-in however often
//   the pass is used. After that the page has to go there and come back once more.
// - The only permission is our own folder, Apps/CookToBook. So everything goes by
//   the list of what is in that folder.
// - A write names the version it replaces. Microsoft does not promise in writing
//   that it looks at that here. If it does not, the numbers in exchange.js are what
//   keeps an edit from getting lost, as with Google.
// - The access token only ever goes to Microsoft Graph. A download has an address
//   that needs none. From April 2027 on Microsoft replaces such addresses, for
//   companies at least, by ones at Graph that do need it.
// - Nothing is loaded for OneDrive until it is used.
import { askedFor, home, leaving } from './away.js'
import { keeper, recall, remember } from './remember.js'
import { busy, offline, Overtaken, SignedOut, Trouble } from './trouble.js'

const client = { client_id: import.meta.env.VITE_ONEDRIVE_CLIENT_ID ?? '' }
const permission = 'Files.ReadWrite.AppFolder'
const scope = `openid profile offline_access ${permission}`
const day = 24 * 60 * 60 * 1000
const kept = keeper('onedrive pass')
const address = 'onedrive file' // where the user can open it
const microsoft = 'https://login.microsoftonline.com/consumers/oauth2/v2.0'
const server = {
  issuer: 'https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0', // all personal accounts
  authorization_endpoint: `${microsoft}/authorize`,
  token_endpoint: `${microsoft}/token`,
}
const graph = 'https://graph.microsoft.com/'
const drive = `${graph}v1.0/me/drive`
const fileName = 'CookToBook recipes.xlsx'

const load = (part) => part().catch(() => {
  throw offline('OneDrive')
})
const library = () => load(() => import('oauth4webapi'))
const excel = () => load(() => import('./excel.js'))
// Never from the browser's own store: old rows with a new version number would undo
// what another device wrote.
const send = (url, options) => fetch(url, { ...options, cache: 'no-store' }).catch(() => {
  throw offline('OneDrive')
})

// The clock of this device may be wrong, and what is checked against it is only a name.
const lenient = (oauth) => ({ ...client, [oauth.clockTolerance]: day / 1000 })

let access // { refresh, token, until }
async function tokenFor({ refresh }) {
  if (access?.refresh === refresh && access.until > Date.now()) return access.token
  const oauth = await library()
  const answer = await oauth.refreshTokenGrantRequest(server, client, oauth.None(), refresh, { [oauth.customFetch]: send })
  if (answer.status === 429 || answer.status >= 500) throw busy('OneDrive')
  const { access_token: token, expires_in: seconds = 0 } = await oauth.processRefreshTokenResponse(server, lenient(oauth), answer).catch((error) => {
    throw error instanceof oauth.ResponseBodyError ? new SignedOut('onedrive') : offline('OneDrive') // Or it broke off halfway.
  })
  access = { refresh, token, until: Date.now() + (seconds - 60) * 1000 }
  return token
}

/** Asks Microsoft Graph. Undefined when there is no such file. */
async function call(pass, url, { headers, ...options } = {}) {
  const response = await send(url, { ...options, headers: { ...headers, Authorization: `Bearer ${await tokenFor(pass)}` } })
  const { status } = response
  if (response.ok) return response
  if (status === 404) return undefined
  if (status === 409 || status === 412) throw new Overtaken()
  if (status === 401) {
    access = undefined
    throw new SignedOut('onedrive')
  }
  if (status === 423) throw Object.assign(new Trouble('The spreadsheet is open in Excel. Close it there, then sync again. Your changes are safe on this device.'), { passes: true })
  if (status === 507) throw new Trouble('Your OneDrive is full. Make some room there, then sync again. Your changes are safe on this device.')
  if (status === 429 || status >= 500) throw busy('OneDrive')
  const { error } = await response.json().catch(() => ({}))
  throw new Trouble(`OneDrive refused this: ${error?.message ?? status}`)
}

async function open(pass, item) {
  const url = item['@microsoft.graph.downloadUrl']
  const response = url.startsWith(graph) ? await call(pass, url) : await send(url)
  if (!response || response.status === 404) return null // Deleted just now.
  if (!response.ok) throw busy('OneDrive')
  const { fromExcel } = await excel()
  const found = { file: item.id, version: item.eTag, ...(await fromExcel(await response.blob())) }
  remember(address, item.webUrl)
  return found
}

export const onedrive = {
  id: 'onedrive',
  name: 'OneDrive',
  company: 'Microsoft',
  ready: Boolean(client.client_id),
  stays: 'Asks for one tap when you come back after a day.',
  leaving: true,
  ...kept,
  pass: () => (kept.pass()?.until > Date.now() ? kept.pass() : null),
  go: (url) => location.assign(url),

  async signIn({ account, choose, then }) {
    const oauth = await library()
    const [state, verifier] = [oauth.generateRandomState(), oauth.generateRandomCodeVerifier()]
    const challenge = await oauth.calculatePKCECodeChallenge(verifier)
    leaving(onedrive, { state, verifier, then })
    const who = choose || !account ? { prompt: 'select_account' } : { login_hint: account }
    onedrive.go(`${server.authorization_endpoint}?${new URLSearchParams({ ...client, scope, state, redirect_uri: home(), response_type: 'code', response_mode: 'query', code_challenge: challenge, code_challenge_method: 'S256', ...who })}`)
    return 'leaving'
  },
  async back(query) {
    const asked = askedFor(onedrive, query)
    if (!asked) return null
    if (asked.refused) return { pass: null, then: asked.then }
    const oauth = await library()
    const until = Date.now() + day - 60000
    const answer = await oauth.authorizationCodeGrantRequest(server, client, oauth.None(), oauth.validateAuthResponse(server, client, query, asked.state), home(), asked.verifier, { [oauth.customFetch]: send })
    const result = await oauth.processAuthorizationCodeResponse(server, lenient(oauth), answer, { requireIdToken: true }).catch(() => {
      throw new Trouble('Microsoft did not sign you in. Try again.')
    })
    if (!result.refresh_token || !result.scope?.includes(permission)) throw new Trouble('Microsoft did not give CookToBook permission to keep its file. Try again.')
    const { preferred_username: account } = oauth.getValidatedIdTokenClaims(result)
    return { pass: { refresh: result.refresh_token, until, account }, then: asked.then }
  },

  link: () => recall(address) ?? 'https://onedrive.live.com/',
  account: async (pass) => pass.account,
  async read(pass, known) {
    // Asking for the folder also makes it.
    const response = await call(pass, `${drive}/special/approot/children`)
    const files = ((await response?.json())?.value ?? []).filter((item) => item.file && /\.xlsx$/i.test(item.name))
    const ours = files.find(({ id }) => id === known) ?? files.find(({ name }) => name === fileName)
    if (ours) return open(pass, ours)
    // Renamed by the user, perhaps. Their other files here are left alone.
    for (const item of files.sort((a, b) => (a.lastModifiedDateTime < b.lastModifiedDateTime ? 1 : -1))) {
      const other = await open(pass, item).catch((error) => {
        if (error instanceof Trouble && !error.passes) return null
        throw error
      })
      if (other) return other
    }
    return null
  },
  async make(pass) {
    const { toExcel } = await excel()
    await call(pass, `${drive}/special/approot:/${encodeURIComponent(fileName)}:/content?@microsoft.graph.conflictBehavior=fail`, { method: 'PUT', body: await toExcel({}) }).catch((error) => {
      if (!(error instanceof Overtaken)) throw error // Another device was first, which is fine.
    })
  },
  async write(pass, { file, version, others }, values) {
    const { toExcel } = await excel()
    const done = await call(pass, `${drive}/items/${file}/content`, { method: 'PUT', headers: { 'If-Match': version }, body: await toExcel(values, others) })
    if (!done) throw new Overtaken() // Deleted just now.
  },
}
