// Purpose: a stand-in for OneDrive, with the few calls the app makes. It keeps the
// rows of the Excel files, so tests can look at and change them, and behaves as
// Microsoft's documentation says. `locks`: whether an upload looks at If-Match,
// which the documentation leaves open. `clock`: seconds that theirs is ahead of ours.
//
// Rules and pitfalls:
// - It is not OneDrive. Only a real account shows that sign-in fits.
import { pack, unpack, versionOf } from './xlsx.js'

const issuer = 'https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0'
const part = (value) => btoa(JSON.stringify(value)).replaceAll('=', '').replaceAll('+', '-').replaceAll('/', '_')

export function makeOneDrive({ account = 'cook@example.com', locks = true } = {}) {
  const files = []
  const cloud = { files, account, calls: [], fail: null, before: null, after: null, revoked: [], codes: {}, sent: [], clock: 0 }
  const reply = (body, status = 200) => {
    const file = body instanceof Uint8Array
    // jsdom has a Blob of its own.
    return Object.assign(
      new Response(file ? body : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
      file && { blob: async () => new Blob([body]) },
    )
  }
  const refuse = (code, status) => reply({ error: { code, message: code } }, status)
  cloud.tab = (title, file = files.at(-1)) => file.tabs.find((t) => t.title === title).cells
  cloud.edit = (title, find, heading, value) => {
    const cells = cloud.tab(title)
    cells.slice(1).find((r) => find.every((text) => r.includes(text)))[cells[0].indexOf(heading)] = value
  }
  const versionOfFile = (file) => `"{${file.id}},${versionOf(file.tabs)}"`
  const facts = (file) => ({
    id: file.id,
    name: file.name,
    file: {},
    eTag: versionOfFile(file),
    lastModifiedDateTime: '2026-12-26T00:00:00Z',
    webUrl: `https://onedrive.live.com/open/${file.id}`,
    '@microsoft.graph.downloadUrl': `${cloud.atGraph ? 'https://graph.microsoft.com/beta/me' : 'https://my.microsoftpersonalcontent.com'}/download/${encodeURIComponent(file.id)}`,
  })
  const here = () => files.filter((f) => !f.trashed)

  cloud.fetch = async (url, { method = 'GET', headers = {}, body, cache } = {}) => {
    const { hostname, pathname, search } = new URL(url)
    const upload = method === 'PUT'
    const authorization = new Headers(headers).get('Authorization')
    cloud.calls.push(`${upload ? 'POST' : 'GET'} ${pathname}`)
    cloud.sent.push({ hostname, authorization, cache })
    const failing = cloud.fail?.(pathname, upload)
    if (failing === 'offline') throw new TypeError('Failed to fetch')
    if (failing === 'halfway') return new Response('{"access', { headers: { 'Content-Type': 'application/json' } })
    if (failing) return refuse('someReason', failing)
    if (hostname === 'login.microsoftonline.com') {
      const form = new URLSearchParams(body)
      const now = Math.floor(Date.now() / 1000) + cloud.clock
      const about = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: issuer, aud: form.get('client_id'), sub: 'x', iat: now, nbf: now, exp: now + 3600, preferred_username: cloud.account })}.${part('signature')}`
      const tokens = {
        id_token: about,
        token_type: 'Bearer',
        access_token: 'short',
        expires_in: 3600,
        refresh_token: 'pass',
        scope: 'openid profile https://graph.microsoft.com/Files.ReadWrite.AppFolder',
      }
      if (form.get('grant_type') === 'authorization_code') {
        const code = cloud.codes[form.get('code')]
        return code && form.get('code_verifier') ? reply({ ...tokens, ...code }) : reply({ error: 'invalid_grant' }, 400)
      }
      return form.get('refresh_token') === 'pass' && !cloud.revoked.length ? reply(tokens) : reply({ error: 'invalid_grant' }, 400)
    }
    const download = /\/download\/(.+)$/.exec(pathname)
    if (hostname === 'graph.microsoft.com' ? authorization !== 'Bearer short' || cloud.revoked.length : authorization)
      return refuse('InvalidAuthenticationToken', 401)
    await cloud.before?.(pathname, upload)
    if (download) {
      const file = here().find(({ id }) => id === decodeURIComponent(download[1]))
      return file ? reply(await pack(file.tabs)) : refuse('itemNotFound', 404)
    }
    const folder = '/v1.0/me/drive/special/approot'
    if (pathname === `${folder}/children`)
      return reply({ value: [{ id: 'photos', name: 'Photos.xlsx', folder: {} }, ...here().map(facts)] })
    if (upload) {
      const named = pathname.startsWith(`${folder}:/`) && decodeURIComponent(/:\/(.+):\/content$/.exec(pathname)[1])
      const file = here().find((f) =>
        named ? f.name.toLowerCase() === named.toLowerCase() : pathname === `/v1.0/me/drive/items/${f.id}/content`,
      )
      if (named && file && search.includes('conflictBehavior=fail')) return refuse('nameAlreadyExists', 409)
      if (!named && !file) return refuse('itemNotFound', 404)
      const tabs = await unpack(body)
      if (!named && locks && headers['If-Match'] !== versionOfFile(file)) return refuse('preconditionFailed', 412)
      if (file) file.tabs = tabs
      else files.push({ id: `AB12!file${files.length + 1}`, name: named, tabs })
      const made = facts(file ?? files.at(-1))
      if (!named) await cloud.after?.()
      return reply(made, file ? 200 : 201)
    }
    throw new Error(`The stand-in does not know ${pathname}`)
  }
  return cloud
}
