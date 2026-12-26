// Purpose: a stand-in for Dropbox, with the few calls the app makes. It keeps the
// rows of the Excel files, so tests can look at and change them, and behaves as
// Dropbox's documentation says: a write that names an older version is refused.
//
// Rules and pitfalls:
// - It is not Dropbox. Only a real account shows that sign-in fits.
import readFile from 'read-excel-file/universal-single-thread'
import writeFile from 'write-excel-file/universal-single-thread'

const types = { number: Number, boolean: Boolean, string: String }

export function makeDropbox(account = 'cook@example.com') {
  const files = []
  const dropbox = { files, account, calls: [], fail: null, before: null, after: null, revoked: [], codes: {} }
  const reply = (body, status = 200, headers = {}) => {
    const file = body instanceof Uint8Array
    // jsdom has a Blob of its own.
    return Object.assign(new Response(file ? body : JSON.stringify(body), { status, headers }), file && { blob: async () => new Blob([body]) })
  }
  const refuse = (summary, status = 409) => reply({ error_summary: `${summary}/..`, error: {} }, status)
  dropbox.tab = (title, file = files.at(-1)) => file.tabs.find((t) => t.title === title).cells
  dropbox.edit = (title, find, heading, value) => {
    const cells = dropbox.tab(title)
    cells.slice(1).find((r) => find.every((text) => r.includes(text)))[cells[0].indexOf(heading)] = value
  }
  // Also different after an edit by hand.
  const revOf = (file) => `rev${[...JSON.stringify(file.tabs)].reduce((sum, c) => (sum * 31 + c.codePointAt(0)) | 0, 7)}`
  const facts = (file) => ({ id: file.id, name: file.path.slice(1), path_display: file.path, rev: revOf(file) })
  const at = (path) => files.find((f) => !f.trashed && (f.id === path || f.path.toLowerCase() === path.toLowerCase()))

  dropbox.fetch = async (url, { headers = {}, body } = {}) => {
    const { pathname, searchParams } = new URL(url)
    const upload = pathname === '/2/files/upload'
    dropbox.calls.push(`${upload ? 'POST' : 'GET'} ${pathname}`)
    const failing = dropbox.fail?.(pathname, upload)
    if (failing === 'offline') throw new TypeError('Failed to fetch')
    if (failing) return refuse('some_reason', failing)
    if (pathname === '/oauth2/token') {
      if (searchParams.get('grant_type') === 'authorization_code') {
        const code = dropbox.codes[searchParams.get('code')]
        return code ? reply({ access_token: 'short', expires_in: 14400, refresh_token: 'pass', scope: code.scope }) : reply({ error: 'invalid_grant' }, 400)
      }
      const refresh = searchParams.get('refresh_token')
      return refresh === 'pass' && !dropbox.revoked.includes(refresh) ? reply({ access_token: 'short', expires_in: 14400 }) : reply({ error: 'invalid_grant' }, 400)
    }
    if (headers.Authorization !== 'Bearer short' || dropbox.revoked.length) return refuse('invalid_access_token', 401)
    await dropbox.before?.(pathname, upload)
    if (pathname === '/2/users/get_current_account') return reply({ email: dropbox.account })
    if (pathname === '/2/auth/token/revoke') return dropbox.revoked.push('pass'), reply(null)
    if (pathname === '/2/files/list_folder') return reply({ entries: files.filter((f) => !f.trashed).map((f) => ({ '.tag': 'file', ...facts(f) })), has_more: false })
    const sent = JSON.parse(headers['Dropbox-API-Arg'])
    const file = at(sent.path)
    if (pathname === '/2/files/download') {
      if (!file) return refuse('path/not_found')
      const { rev } = facts(file)
      const sheets = file.tabs.map(({ title, cells }) => ({ sheet: title, data: cells.map((row) => Array.from(row, (value) => (value === undefined || value === null || value === '' ? null : { value, type: types[typeof value] ?? Date, ...(value instanceof Date && { format: 'yyyy-mm-dd' }) }))) }))
      return reply(new Uint8Array(await (await writeFile(sheets)).toArrayBuffer()), 200, { 'dropbox-api-result': JSON.stringify({ ...facts(file), rev }) })
    }
    if (upload) {
      const tabs = (await readFile(await body.arrayBuffer(), { trim: false })).map(({ sheet, data }) => ({ title: sheet, cells: data.map((row) => row.map((cell) => cell ?? '')) }))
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
