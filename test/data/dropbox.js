// Purpose: a stand-in for Dropbox, with the few calls the app makes. It keeps the
// rows of the Excel files, so tests can look at and change them, and behaves as
// Dropbox's documentation says: a write that names an older version is refused.
//
// Rules and pitfalls:
// - `old` files were last written long ago.
// - A shared file is plain text in `text`, and `links` are the links that work.
//   Without an account, only a file with a link can be read.
// - A file keeps its id when it is moved, but its version changes, as Dropbox says.
// - A font file is plain bytes in `bytes`.
// - It is not Dropbox. Only a real account shows that sign-in fits.
import { createHash } from 'node:crypto'
import { pack, unpack, versionOf } from './xlsx.js'

const sha = (data) => createHash('sha256').update(data).digest()

export function makeDropbox(account = 'cook@example.com') {
  const files = []
  const links = new Map() // from the link to the id of its file
  const dropbox = { files, links, visibility: 'public', account, calls: [], fail: null, before: null, after: null, revoked: [], codes: {} }
  const reply = (body, status = 200, headers = {}) => {
    const file = body instanceof Uint8Array
    // jsdom has a Blob of its own.
    return Object.assign(
      new Response(file ? body : JSON.stringify(body), { status, headers }),
      file && { blob: async () => new Blob([body]) },
    )
  }
  const refuse = (summary, status = 409) => reply({ error_summary: `${summary}/..`, error: {} }, status)
  dropbox.tab = (title, file = files.findLast((f) => f.tabs)) => file.tabs.find((t) => t.title === title).cells
  dropbox.edit = (title, find, heading, value) => {
    const cells = dropbox.tab(title)
    cells.slice(1).find((r) => find.every((text) => r.includes(text)))[cells[0].indexOf(heading)] = value
  }
  const revOf = (file) => `rev${versionOf([file.path, file.tabs ?? file.text ?? [...file.bytes]])}`
  const facts = (file) => ({
    id: file.id,
    name: file.path.split('/').at(-1),
    path_display: file.path,
    path_lower: file.path.toLowerCase(),
    rev: revOf(file),
    server_modified: new Date(Date.now() - (file.old ? 7200000 : 0)).toISOString(),
    ...(file.text && { content_hash: sha(sha(file.text)).toString('hex') }),
  })
  const at = (path) => files.find((f) => !f.trashed && (f.id === path || f.path.toLowerCase() === path.toLowerCase()))

  dropbox.fetch = async (url, { headers = {}, body } = {}) => {
    const { hostname, pathname, searchParams } = new URL(url)
    if (hostname === 'dl.dropboxusercontent.com') {
      if (dropbox.fail?.(pathname, false)) throw new TypeError('Failed to fetch')
      const id = links.get(`https://www.dropbox.com${pathname}?rlkey=${searchParams.get('rlkey')}&dl=0`)
      const file = files.find((f) => f.id === id && !f.trashed)
      return file ? new Response(file.text) : new Response('', { status: 404 })
    }
    const upload = pathname === '/2/files/upload'
    dropbox.calls.push(`${upload ? 'POST' : 'GET'} ${pathname}`)
    const failing = dropbox.fail?.(pathname, upload)
    if (failing === 'offline') throw new TypeError('Failed to fetch')
    if (failing) return refuse('some_reason', failing)
    if (pathname === '/oauth2/token') {
      if (searchParams.get('grant_type') === 'authorization_code') {
        const code = dropbox.codes[searchParams.get('code')]
        return code
          ? reply({ access_token: 'short', expires_in: 14400, refresh_token: 'pass', scope: code.scope })
          : reply({ error: 'invalid_grant' }, 400)
      }
      const refresh = searchParams.get('refresh_token')
      return refresh === 'pass' && !dropbox.revoked.includes(refresh)
        ? reply({ access_token: 'short', expires_in: 14400 })
        : reply({ error: 'invalid_grant' }, 400)
    }
    if (headers.Authorization !== 'Bearer short' || dropbox.revoked.length) return refuse('invalid_access_token', 401)
    await dropbox.before?.(pathname, upload)
    if (pathname === '/2/users/get_current_account') return reply({ email: dropbox.account })
    if (pathname === '/2/auth/token/revoke') return (dropbox.revoked.push('pass'), reply(null))
    if (pathname === '/2/files/list_folder')
      return reply({
        entries: files
          .filter(
            (f) => !f.trashed && f.path.startsWith(JSON.parse(body).path) && !f.path.slice(JSON.parse(body).path.length + 1).includes('/'),
          )
          .map((f) => ({ '.tag': 'file', ...facts(f) })),
        has_more: false,
      })
    if (pathname === '/2/sharing/create_shared_link_with_settings') {
      const id = at(JSON.parse(body).path).id
      const link = `https://www.dropbox.com/scl/fi/abc${links.size}/${at(id).path.split('/').at(-1)}?rlkey=key${links.size}&dl=0`
      links.set(link, id)
      return reply({ '.tag': 'file', url: link, link_permissions: { resolved_visibility: { '.tag': dropbox.visibility } } })
    }
    if (pathname === '/2/sharing/revoke_shared_link')
      return links.delete(JSON.parse(body).url) ? reply(null) : refuse('shared_link_not_found')
    if (pathname === '/2/files/delete_v2') {
      const file = at(JSON.parse(body).path)
      if (!file) return refuse('path_lookup/not_found')
      file.trashed = true
      return reply({ metadata: facts(file) })
    }
    if (pathname === '/2/files/move_v2') {
      const { from_path, to_path } = JSON.parse(body)
      const file = at(from_path)
      if (!file) return refuse('from_lookup/not_found')
      if (at(to_path)) return refuse('to/conflict/file')
      file.path = to_path
      return reply({ metadata: facts(file) })
    }
    const sent = JSON.parse(headers['Dropbox-API-Arg'])
    const file = at(sent.path)
    if (pathname === '/2/files/download') {
      if (!file) return refuse('path/not_found')
      const { rev } = facts(file)
      return reply(file.bytes ?? (await pack(file.tabs)), 200, { 'dropbox-api-result': JSON.stringify({ ...facts(file), rev }) })
    }
    if (upload && typeof body === 'string') {
      if (file && sent.mode['.tag'] !== 'overwrite') return refuse('path/conflict/file')
      if (!file && sent.path.startsWith('id:')) return refuse('path/not_found')
      if (file) file.text = body
      else files.push({ id: `id:file${files.length + 1}`, path: sent.path, text: body })
      return reply(facts(file ?? files.at(-1)))
    }
    if (upload && sent.path.startsWith('/Fonts/')) {
      const bytes = new Uint8Array(await body.arrayBuffer())
      if (file) file.bytes = bytes
      else files.push({ id: `id:file${files.length + 1}`, path: sent.path, bytes })
      return reply(facts(file ?? files.at(-1)))
    }
    if (upload) {
      const tabs = await unpack(body)
      const { mode } = sent
      if (mode['.tag'] === 'add' ? file : !file || mode.update !== revOf(file)) return refuse('path/conflict/file')
      if (file) file.tabs = tabs
      else files.push({ id: `id:file${files.length + 1}`, path: sent.path, tabs })
      const made = facts(file ?? files.at(-1))
      if (mode['.tag'] !== 'add') await dropbox.after?.()
      return reply(made)
    }
    throw new Error(`The stand-in does not know ${pathname}`)
  }
  return dropbox
}
