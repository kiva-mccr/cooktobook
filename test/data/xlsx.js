// Purpose: what the stand-ins for services that keep files have in common: tabs of
// rows to an Excel file and back.
import readFile from 'read-excel-file/universal-single-thread'
import writeFile from 'write-excel-file/universal-single-thread'

const types = { number: Number, boolean: Boolean, string: String }
const cellOf = (value) =>
  value === undefined || value === null || value === ''
    ? null
    : { value, type: types[typeof value] ?? Date, ...(value instanceof Date && { format: 'yyyy-mm-dd' }) }

export async function pack(tabs) {
  const sheets = tabs.map(({ title, cells }) => ({ sheet: title, data: cells.map((row) => Array.from(row, cellOf)) }))
  return new Uint8Array(await (await writeFile(sheets)).toArrayBuffer())
}
export const unpack = async (body) =>
  (await readFile(await body.arrayBuffer(), { trim: false })).map(({ sheet, data }) => ({
    title: sheet,
    cells: data.map((row) => row.map((cell) => cell ?? '')),
  }))

/** Also different after an edit by hand. */
export const versionOf = (tabs) => [...JSON.stringify(tabs)].reduce((sum, c) => (sum * 31 + c.codePointAt(0)) | 0, 7)
