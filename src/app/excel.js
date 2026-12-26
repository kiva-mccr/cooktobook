// Purpose: turns the tabs of the spreadsheet into an Excel file and back, for
// services that keep files.
//
// Rules and pitfalls:
// - The whole file is written each time. Tabs that people added go along with
//   what is in their cells, but colours, widths and formulas do not.
// - Text cells are marked as text, also empty ones. Otherwise Excel turns "1/2"
//   into a date as someone types it.
import readFile from 'read-excel-file/universal-single-thread'
import writeFile from 'write-excel-file/universal-single-thread'
import { isText, tabNames } from './sheet.js'
import { Trouble } from './trouble.js'

const types = { number: Number, boolean: Boolean, string: String }
function cellOf(value, asText) {
  if (value instanceof Date) return { value, type: Date, format: 'yyyy-mm-dd' }
  if (value === '' || value === null || value === undefined) return asText ? { value: '', type: String, format: '@' } : null
  return { value, type: types[typeof value], ...(typeof value === 'string' && { format: '@' }) }
}
const plain = (value) => (value instanceof Date ? value.toISOString().replace('T00:00:00.000Z', '') : value ?? '')

export function toExcel(values, others = []) {
  const ours = tabNames.map((sheet) => ({ sheet, stickyRowsCount: 1, data: (values[sheet] ?? []).map((row) => row.map((cell, i) => cellOf(cell, isText(sheet, values[sheet][0][i])))) }))
  return writeFile([...ours, ...others.map(({ sheet, data }) => ({ sheet, data: data.map((row) => row.map((cell) => cellOf(cell))) }))]).toBlob()
}

/** Returns { values, others }: our tabs, and those that people added. */
export async function fromExcel(file) {
  let tabs
  try {
    tabs = await readFile(file, { trim: false })
  } catch {
    throw new Trouble('The spreadsheet is damaged and cannot be opened. Bring back an older version of the file, then sync again.')
  }
  const missing = tabNames.find((name) => !tabs.some(({ sheet }) => sheet === name))
  if (missing) throw new Trouble(`The tab “${missing}” is missing from the spreadsheet. Bring back an older version of the file, then sync again.`)
  return {
    values: Object.fromEntries(tabNames.map((name) => [name, tabs.find(({ sheet }) => sheet === name).data.map((row) => row.map(plain))])),
    others: tabs.filter(({ sheet }) => !tabNames.includes(sheet)),
  }
}
