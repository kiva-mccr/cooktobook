// Purpose: keeps the recipes in an Excel file in the user's own Dropbox. What
// each function must do is in services.js.
//
// Rules and pitfalls:
// - The app key is public by design. There is no secret, and none may be added.
// - Signing in leaves the page and comes back to it, because phones handle that
//   better than a second window. What is being typed is kept (see app.jsx).
// - Dropbox lets us in until the user ends it. So the pass is a lasting key to our
//   own folder: it stays in this browser, and is never put with the recipes.
// - "sharing.write" is for sharing a book with friends (see friends.js).
// - Every write names the version it replaces. Dropbox refuses it when another
//   device was first.
// - Nothing is loaded for Dropbox until it is used.
import { askedFor, home, leaving } from './away.js'
import { keeper } from './remember.js'
import { busy, offline, Overtaken, SignedOut, Trouble } from './trouble.js'

const clientId = import.meta.env.VITE_DROPBOX_APP_KEY ?? ''
const path = '/CookToBook recipes.xlsx'
const fontAt = (hash) => `/Fonts/${hash}.ttf`
const shared = '/Shared with friends'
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
    if (/email_not_verified/.test(said)) throw new Trouble('Dropbox makes links only when your email address there is confirmed. Do that at Dropbox, then try again.')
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
  fonts: {
    async list(pass) {
      const { entries = [] } = (await call(pass, 'filesListFolder', { path: '/Fonts' })) ?? {}
      // Other files that people put there are left alone.
      return entries.flatMap((entry) => (entry['.tag'] === 'file' && /^[\da-f]{64}\.ttf$/.test(entry.name) ? [{ hash: entry.name.slice(0, 64), at: entry.server_modified }] : []))
    },
    async read(pass, hash) {
      const file = await call(pass, 'filesDownload', { path: fontAt(hash) })
      return file ? new Uint8Array(file.fileBlob ? await file.fileBlob.arrayBuffer() : file.fileBinary) : null
    },
    write: (pass, hash, bytes) => call(pass, 'filesUpload', { path: fontAt(hash), contents: new Blob([bytes]), mode: { '.tag': 'overwrite' }, mute: true }),
    remove: (pass, hash) => call(pass, 'filesDeleteV2', { path: fontAt(hash) }),
  },
  sharing: {
    async list(pass) {
      const { entries = [] } = (await call(pass, 'filesListFolder', { path: shared })) ?? {}
      return entries.filter((entry) => entry['.tag'] === 'file').map((entry) => ({ file: entry.id, name: entry.name, hash: entry.content_hash, at: entry.server_modified }))
    },
    // As Dropbox describes it: the hash of the hashes of each 4 MB.
    async hash(text) {
      const bytes = new TextEncoder().encode(text)
      const sha = async (part) => new Uint8Array(await crypto.subtle.digest('SHA-256', part))
      const parts = []
      for (let at = 0; at < bytes.length; at += 4194304) parts.push(...(await sha(bytes.subarray(at, at + 4194304))))
      return [...(await sha(new Uint8Array(parts)))].map((n) => n.toString(16).padStart(2, '0')).join('')
    },
    async make(pass, name, contents) {
      const { id: file } = await call(pass, 'filesUpload', { path: `${shared}/${name}.json`, contents, mode: { '.tag': 'add' }, mute: true })
      try {
        const { url, link_permissions } = await call(pass, 'sharingCreateSharedLinkWithSettings', { path: file })
        // A company may let only its own people in.
        if ((link_permissions?.resolved_visibility?.['.tag'] ?? 'public') !== 'public') throw new Trouble('Your Dropbox does not let everyone open its links, so friends could not see the book. Nothing is shared.')
        return { file, url }
      } catch (error) {
        await call(pass, 'filesDeleteV2', { path: file }).catch(() => {})
        throw error
      }
    },
    write: async (pass, file, contents) => Boolean(await call(pass, 'filesUpload', { path: file, contents, mode: { '.tag': 'overwrite' }, mute: true })),
    async stop(pass, { file, url }) {
      if (url) await call(pass, 'sharingRevokeSharedLink', { url })
      await call(pass, 'filesDeleteV2', { path: file })
    },
  },
}
