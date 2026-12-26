// Purpose: writes down which letters are in each piece of the Noto Sans fonts, for
// src/book/letter-files.js. Run `npm run letters` after updating those fonts.
//
// Rules and pitfalls:
// - The lists that come with the fonts (unicode.json) name thousands of letters
//   that are not in the files, and each would print as an empty box. So the files
//   themselves are read here.
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { woffDecode } from 'woff-lib/woff/decode'

/** All codes in a .ttf file, from low to high. */
export function codesIn(file) {
  const font = Buffer.from(file)
  const table = Array.from({ length: font.readUInt16BE(4) }, (_, i) => 12 + i * 16).find((at) => font.toString('latin1', at, at + 4) === 'cmap')
  const cmap = font.subarray(font.readUInt32BE(table + 8))
  const parts = Array.from({ length: cmap.readUInt16BE(2) }, (_, i) => cmap.subarray(cmap.readUInt32BE(8 + i * 8)))
  const codes = new Set()
  for (const part of parts) {
    if (part.readUInt16BE(0) === 12) {
      for (let i = 0; i < part.readUInt32BE(12); i++) for (let code = part.readUInt32BE(16 + i * 12); code <= part.readUInt32BE(20 + i * 12); code++) codes.add(code)
    }
    if (part.readUInt16BE(0) !== 4) continue
    const size = part.readUInt16BE(6)
    for (let i = 0; i < size; i += 2) {
      const [end, start, delta, offset] = [14 + i, 16 + size + i, 16 + size * 2 + i, 16 + size * 3 + i].map((at) => part.readUInt16BE(at))
      for (let code = start; code <= end && code < 0xffff; code++) {
        const glyph = offset ? part.readUInt16BE(16 + size * 3 + i + offset + (code - start) * 2) : code + delta
        if (glyph % 65536) codes.add(code)
      }
    }
  }
  return [...codes].sort((a, b) => a - b)
}

/** "5b,4e00-4e03" */
function asText(codes) {
  const stretches = []
  for (const code of codes) {
    if (stretches.at(-1)?.[1] === code - 1) stretches.at(-1)[1] = code
    else stretches.push([code, code])
  }
  return stretches.map(([first, last]) => (first === last ? [first] : [first, last]).map((code) => code.toString(16)).join('-')).join()
}

/** { jp: { 82: '4e00-4e03,…' } } */
export async function allPieces() {
  const all = {}
  for (const name of ['arabic', 'hebrew', 'jp', 'kr', 'sc', 'tc']) {
    const folder = `node_modules/@fontsource/noto-sans-${name}/files`
    all[name] = {}
    for (const file of (await readdir(folder)).sort()) {
      const piece = file.match(/-(\d+|arabic|hebrew)-400-normal\.woff$/)?.[1]
      if (!piece) continue
      const bold = codesIn(await woffDecode(await readFile(`${folder}/${file.replace('-400-', '-700-')}`)))
      const regular = codesIn(await woffDecode(await readFile(`${folder}/${file}`)))
      all[name][piece] = asText(regular.filter((code) => code > 0x58f && bold.includes(code)))
    }
  }
  return all
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await writeFile('src/book/letters.json', `${JSON.stringify(await allPieces(), null, 1)}\n`)
