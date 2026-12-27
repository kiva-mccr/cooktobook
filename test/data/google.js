// Purpose: a stand-in for Google Drive and Sheets, with the few calls the app
// makes. It behaves as Google's documentation says: blank cells at the end of a
// row are left out, writing outside the grid is refused, and a batch is done
// whole or not at all.
//
// Rules and pitfalls:
// - It is not Google. Only a real account shows that sign-in and formats fit.
export function makeGoogle(account = 'cook@example.com') {
  const files = []
  const google = { files, account, calls: [], fail: null, before: null }
  const json = (body, status = 200) => ({ ok: status < 300, status, json: async () => structuredClone(body) })
  const tab = (title, sheetId) => ({ title, sheetId, rowCount: 1000, columnCount: 26, cells: [] })
  google.tab = (title, file = files.at(-1)) => file.tabs.find((t) => t.title === title).cells
  /** Changes a cell as a person would: by its heading and what else is in the row. */
  google.edit = (title, find, heading, value) => {
    const cells = google.tab(title)
    cells.slice(1).find((r) => find.every((text) => r.includes(text)))[cells[0].indexOf(heading)] = value
  }
  google.fetch = async (url, { headers, body } = {}) => {
    const { pathname, searchParams: query } = new URL(url)
    const sent = body && JSON.parse(body)
    google.calls.push(`${sent ? 'POST' : 'GET'} ${pathname}`)
    if (headers.Authorization !== 'Bearer pass') return json({ error: { message: 'no' } }, 401)
    const failing = google.fail?.(pathname, sent)
    if (failing === 'offline') throw new TypeError('Failed to fetch')
    if (failing) return json({ error: { message: 'Some reason' } }, failing)
    await google.before?.(pathname, sent)
    if (pathname === '/drive/v3/about') return json({ user: { emailAddress: google.account } })
    if (pathname === '/drive/v3/files') {
      if (!sent)
        return json({
          files: files.filter((f) => !f.trashed && !f.unlisted && f.appProperties?.cooktobook === 'recipes').map(({ id }) => ({ id })),
        })
      files.push({ id: `file${files.length + 1}`, ...sent, tabs: [tab('Sheet1', 0)] })
      return json({ id: files.at(-1).id })
    }
    const known = pathname.match(/^\/drive\/v3\/files\/(\w+)$/)
    if (known) {
      const file = files.find((f) => f.id === known[1])
      return file ? json({ id: file.id, trashed: Boolean(file.trashed) }) : json({ error: { message: 'File not found' } }, 404)
    }
    const [, id, action] = pathname.match(/^\/v4\/spreadsheets\/(\w+)(.*)$/)
    const file = files.find((f) => f.id === id)
    const named = (range) => file.tabs.find((t) => t.title === range.match(/^'(.+?)'/)[1])
    if (!action)
      return json({
        sheets: file.tabs.map(({ title, sheetId, rowCount, columnCount }) => ({
          properties: { title, sheetId, gridProperties: { rowCount, columnCount } },
        })),
      })
    if (action === ':batchUpdate') {
      // Refused as a whole, or done as a whole.
      const tabs = structuredClone(file.tabs)
      const by = (sheetId) => tabs.find((t) => t.sheetId === sheetId)
      for (const { updateSheetProperties: change, addSheet, appendDimension: grow, updateCells: write } of sent.requests) {
        if (change) by(change.properties.sheetId).title = change.properties.title
        if (addSheet) tabs.push(tab(addSheet.properties.title, tabs.length))
        if (grow) by(grow.sheetId)[grow.dimension === 'ROWS' ? 'rowCount' : 'columnCount'] += grow.length
        if (write) {
          const { rowCount, columnCount } = by(write.range.sheetId)
          const { startColumnIndex: from, endColumnIndex: to = Infinity } = write.range
          const { cells: old } = by(write.range.sheetId)
          const part = write.rows.map((row) => row.values.map(({ userEnteredValue: value }) => (value ? Object.values(value)[0] : '')))
          if (part.some((row) => row.length > to - from)) return json({ error: { message: 'outside the range' } }, 400)
          const cells = Array.from({ length: Math.max(old.length, part.length) }, (_, i) => {
            const row = [...(old[i] ?? [])].slice(0, from)
            while (row.length < from) row.push('')
            row.push(...(part[i] ?? []))
            if (old[i]?.length > to) {
              while (row.length < to) row.push('')
              row.push(...old[i].slice(to))
            }
            return row
          })
          if (cells.length > rowCount || cells.some((row) => row.length > columnCount))
            return json({ error: { message: 'outside the grid' } }, 400)
          if (cells.flat().some((cell) => String(cell).length > 50000))
            return json({ error: { message: 'more than the maximum of 50000 characters' } }, 400)
          by(write.range.sheetId).cells = cells
        }
      }
      file.tabs = tabs
      if (sent.requests.some((request) => request.updateCells)) await google.after?.()
      return json({})
    }
    if (action === '/values:batchGet') {
      return json({
        valueRanges: query.getAll('ranges').map((range) => {
          const rows = named(range).cells.map((row) =>
            row.slice(0, row.findLastIndex((cell) => cell !== '' && cell !== undefined) + 1).map((cell) => cell ?? ''),
          )
          const values = rows.slice(0, rows.findLastIndex((row) => row.length) + 1)
          return values.length ? { range, values } : { range }
        }),
      })
    }
    throw new Error(`The stand-in does not know ${pathname}`)
  }
  return google
}
