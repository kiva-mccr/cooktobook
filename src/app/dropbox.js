// Purpose: keeps the recipes in an Excel file in the user's own Dropbox. What
// each function must do is in services.js.
//
// Rules and pitfalls:
// - The app key is public by design. There is no secret, and none may be added.
// - Signing in leaves the page and comes back to it, because phones handle that
//   better than a second window. What is being typed is kept (see app.jsx).
// - Dropbox lets us in until the user ends it. So the pass is a lasting key to our
//   own folder: it stays in this browser, and is never put with the recipes.
// - "sharing.write" is for sharing a book with friends, which is not built yet.
//   Asked for already, because a new permission means connecting again.
// - Every write names the version it replaces. Dropbox refuses it when another
//   device was first.
// - Nothing is loaded for Dropbox until it is used.
import { askedFor, home, leaving } from './away.js'
import { keeper } from './remember.js'
import { busy, offline, Overtaken, SignedOut, Trouble } from './trouble.js'

const clientId = import.meta.env.VITE_DROPBOX_APP_KEY ?? ''
const path = '/CookToBook recipes.xlsx'
const scopes = ['account_info.read', 'files.metadata.read', 'files.content.read', 'files.content.write', 'sharing.write']
const kept = keeper('dropbox pass')
const load = (part) => part().catch(() => {
  throw offline('Dropbox')
})
const sdk = () => load(() => import('dropbox'))
const excel = () => load(() => import('./excel.js'))
const send = (...request) => fetch(...request).catch(() => {
  throw offline('Dropbox')
})

let client
/** Does one thing at Dropbox. Undefined when there is no such file. */
async function call(pass, name, options) {
  const { Dropbox } = await sdk()
  if (client?.key !== pass.refresh) client = { key: pass.refresh, box: new Dropbox({ clientId, refreshToken: pass.refresh, fetch: send }) }
  try {
    return (await client.box[name](options)).result
  } catch (error) {
    if (!error.status) throw error
    const said = String(error.error?.error_summary ?? error.error?.error ?? error.status)
    if (/not_found/.test(said)) return undefined
    if (/conflict/.test(said)) throw new Overtaken()
    if (/insufficient_space/.test(said)) throw new Trouble('Your Dropbox is full. Make some room there, then sync again. Your changes are safe on this device.')
    if (/invalid_grant|invalid_access_token|expired_access_token/.test(said)) throw new SignedOut('dropbox')
    if (/too_many/.test(said) || error.status === 429 || error.status >= 500) throw busy('Dropbox')
    throw new Trouble(`Dropbox refused this: ${said}`)
  }
}

export const dropbox = {
  id: 'dropbox',
  name: 'Dropbox',
  company: 'Dropbox',
  ready: Boolean(clientId),
  stays: 'Stays connected by itself.',
  leaving: true,
  ...kept,
  go: (url) => location.assign(url),

  async signIn({ choose, then }) {
    const { DropboxAuth } = await sdk()
    const auth = new DropboxAuth({ clientId, fetch: send })
    const state = crypto.randomUUID()
    const url = await auth.getAuthenticationUrl(home(), state, 'code', 'offline', scopes, 'none', true)
    leaving(dropbox, { state, verifier: auth.getCodeVerifier(), then })
    dropbox.go(url + (choose ? '&force_reauthentication=true' : ''))
    return 'leaving'
  },
  async back(query) {
    const asked = askedFor(dropbox, query)
    if (!asked) return null
    if (asked.refused) return { pass: null, then: asked.then }
    const { DropboxAuth } = await sdk()
    const auth = new DropboxAuth({ clientId, fetch: send })
    auth.setCodeVerifier(asked.verifier)
    const { result } = await auth.getAccessTokenFromCode(home(), query.get('code')).catch((error) => {
      throw error.status ? new Trouble('Dropbox did not sign you in. Try again.') : error
    })
    if (!result.refresh_token || !scopes.every((scope) => result.scope.split(' ').includes(scope))) throw new Trouble('Dropbox did not give CookToBook permission to keep its file. Try again.')
    return { pass: { refresh: result.refresh_token }, then: asked.then }
  },
  leave: (pass) => call(pass, 'authTokenRevoke'),

  // Only an app's own folder is seen, whatever it is called in the user's language.
  link: () => 'https://www.dropbox.com/home/Apps/CookToBook',
  account: async (pass) => (await call(pass, 'usersGetCurrentAccount')).email,
  async read(pass, known) {
    const { fromExcel } = await excel()
    const get = async (at) => {
      const file = at && (await call(pass, 'filesDownload', { path: at }))
      return file ? { file: file.id, rev: file.rev, ...(await fromExcel(file.fileBlob ?? file.fileBinary)) } : null
    }
    const found = (await get(known)) ?? (await get(path))
    if (found) return found
    // Renamed by the user, perhaps. Their other files here are left alone.
    const { entries } = await call(pass, 'filesListFolder', { path: '' })
    const files = entries.filter((entry) => entry['.tag'] === 'file' && /\.xlsx$/i.test(entry.name)).sort((a, b) => (a.server_modified < b.server_modified ? 1 : -1))
    for (const { id } of files) {
      const other = await get(id).catch((error) => {
        if (error instanceof Trouble && !error.passes) return null
        throw error
      })
      if (other) return other
    }
    return null
  },
  async make(pass) {
    const { toExcel } = await excel()
    await call(pass, 'filesUpload', { path, contents: await toExcel({}), mode: { '.tag': 'add' }, mute: true }).catch((error) => {
      if (!(error instanceof Overtaken)) throw error // Another device was first, which is fine.
    })
  },
  async write(pass, { file, rev, others }, values) {
    const { toExcel } = await excel()
    const done = await call(pass, 'filesUpload', { path: file, contents: await toExcel(values, others), mode: { '.tag': 'update', update: rev }, mute: true })
    if (!done) throw new Overtaken() // Deleted just now.
  },
}
