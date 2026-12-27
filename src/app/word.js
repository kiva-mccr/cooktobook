// Notes: word.js.md
import { parseLine } from '../engine/parse-line.js'
import { labelOf, linesOf } from '../engine/sort-text.js'

export class Unreadable extends Error {}

const clean = (text) => text.replace(/\s+/g, ' ').trim()

const blocks = 'p,h1,h2,h3,h4,h5,h6,li'

const amount = /^[\d½¼¾⅓⅔⅛]/
const fact = /^(?:serves|makes|yields?|servings?|(?:prep|cook|baking|total)(?: time)?)\s*:?$/i
/** What an amount without a food is: "2 cups" has a unit, "2" has none. Undefined for anything else. */
function bareAmount(text) {
  const { quantity, unit, ingredient } = amount.test(text) ? parseLine(text) : {}
  return quantity && !ingredient ? { unit } : undefined
}

// "2 cups | flour" and "Flour | 2 cups" are one ingredient, "1 egg | 2 cups milk" are two, and columns headed "Ingredients" and
// "Method" are read one after the other. Other tables are read cell by cell.
function layOut(table) {
  const rows = [...table.rows].map((row) => [...row.cells])
  const said = (cell) => clean(cell.textContent)
  if (rows.length > 1 && rows[0].length > 1 && rows[0].every((cell) => labelOf(said(cell)))) {
    const column = table.ownerDocument.createElement('div')
    for (const i of rows[0].keys()) for (const row of rows) column.append(...(row[i]?.childNodes ?? []))
    table.replaceWith(column)
    return
  }
  // "Eggs | 2" is an ingredient beside "Flour | 2 cups", but "Plum Pie | 14" may be from a list of contents.
  const foodFirst = rows.some((cells) => cells.length === 2 && /^\p{L}/u.test(said(cells[0])) && bareAmount(said(cells[1]))?.unit)
  for (const cells of rows) {
    const single = cells.every((cell) => cell.querySelectorAll(blocks).length <= 1 && !cell.querySelector('br'))
    const texts = cells.map(said).filter(Boolean)
    if (cells.length < 2 || !single || !texts.length) continue
    const [one, two] = texts
    let text
    if (fact.test(one) && texts.length === 2) text = `${one.replace(/\s*:$/, '')}: ${two}`
    else if (foodFirst && texts.length === 2 && /^\p{L}/u.test(one) && one.length <= 40 && bareAmount(two)) text = `${two} ${one}`
    else if (amount.test(said(cells[0])) && one.length <= 25 && (bareAmount(one) || !texts.every((cell) => amount.test(cell))))
      text = texts.join(' ')
    if (!text) continue
    const line = table.ownerDocument.createElement('p')
    line.textContent = text
    cells[0].replaceChildren(line)
    for (const cell of cells.slice(1)) cell.replaceChildren()
  }
}

export function linesOfHtml(html) {
  const { body } = new DOMParser().parseFromString(html, 'text/html')
  for (const table of body.querySelectorAll('table')) layOut(table)
  const lines = []
  let gap = false
  for (const block of body.querySelectorAll(blocks)) {
    if (block.closest('li[id^="footnote-"], li[id^="endnote-"]')) continue
    // The list of contents: links to places in the file itself.
    const link = block.querySelector('a[href^="#"]')
    if (link && clean(link.textContent) && clean(link.textContent) === clean(block.textContent)) continue
    const own = block.cloneNode(true)
    for (const inner of own.querySelectorAll(`${blocks},ul,ol,table`)) inner.remove()
    const notes = [...own.querySelectorAll('a[href^="#footnote-"], a[href^="#endnote-"]')].map((mark) => {
      const note = body.querySelector(`[id="${mark.getAttribute('href').slice(1)}"]`)
      ;(mark.closest('sup') ?? mark).remove()
      return clean(note?.textContent.replace(/↑/g, '') ?? '')
    })
    for (const br of own.querySelectorAll('br')) br.replaceWith('\n')
    const texts = own.textContent.split('\n').map(clean).filter(Boolean)
    const level = Number(block.tagName.match(/^H(\d)$/)?.[1] ?? 0)
    // A heading typed on two lines is still one heading.
    for (const text of level ? [texts.join(' ')].filter(Boolean) : texts) {
      lines.push({ text, level, list: block.closest('ol,ul')?.tagName.toLowerCase() ?? '', gap })
      gap = false
    }
    for (const note of notes.filter(Boolean)) lines.push({ text: `Note: ${note}`, level: 0, list: '', gap: false })
    gap = !texts.length
  }
  return lines
}

export async function readFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const starts = (...codes) => codes.every((code, i) => bytes[i] === code)
  if (starts(0x50, 0x4b, 3, 4)) {
    const { default: mammoth } = await import('mammoth')
    try {
      const options = { ignoreEmptyParagraphs: false, convertImage: mammoth.images.imgElement(async () => ({ src: '' })) }
      // The browser build takes one, and Node (the tests) the other.
      const { value } = await mammoth.convertToHtml({ arrayBuffer: bytes.buffer, buffer: globalThis.Buffer?.from(bytes) }, options)
      return linesOfHtml(value)
    } catch {
      throw new Unreadable('This file could not be read. If it is a Word file, open it in Word, save it again as .docx, and try that one.')
    }
  }
  // Old Word files, RTF, PDF and pictures.
  if (starts(0xd0, 0xcf, 0x11, 0xe0) || starts(0x7b, 0x5c, 0x72, 0x74, 0x66))
    throw new Unreadable(
      'This is an older kind of file. Open it in Word, save it as .docx, and try that one. Or copy the text and paste it.',
    )
  const decode = (encoding) => {
    try {
      return new TextDecoder(encoding, { fatal: true }).decode(bytes)
    } catch {}
  }
  // Older Windows programs save text in a code of their own.
  const text = starts(0xff, 0xfe)
    ? decode('utf-16le')
    : starts(0xfe, 0xff)
      ? decode('utf-16be')
      : (decode('utf-8') ?? decode('windows-1252'))
  if (text === undefined || starts(0x25, 0x50, 0x44, 0x46) || /[\0-\x08]/.test(text))
    throw new Unreadable('This kind of file cannot be opened. Word files (.docx) and plain text can. Or copy the text and paste it.')
  return linesOf(text)
}
