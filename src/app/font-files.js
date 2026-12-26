// Purpose: brings the font files of people's own styles to the online storage, and
// from there to their other devices. The styles themselves are in the spreadsheet.
//
// Rules and pitfalls:
// - The folder is looked at each time, and nothing is remembered about it. So a file
//   that got lost there comes back from any device that has it.
// - A file is named by the hash of its bytes (see own-fonts.js), and is only kept
//   when that fits.
// - Another device may add a file just before its style can be seen, so only files
//   that no style uses for an hour are deleted.
import { addFont, hashOf, readFont } from '../book/own-fonts.js'
import { recall, remember } from './remember.js'
import { load } from './store.js'
import { Trouble } from './trouble.js'

const hour = 3600000
/** The fonts of the styles, and of the styles that binders were printed in. */
const usedIn = ({ styles, binders }) => [...styles, ...Object.values(binders).map((binder) => binder?.now?.look.style)].flatMap((style) => style?.font?.files ?? [])

/** Brings both sides up to date, after a sync. `sheet` is what readSheet() found. */
export async function carryFonts({ fonts, name }, pass, sheet) {
  const wanted = new Set(usedIn(await load()))
  // Most people have no fonts of their own.
  if (!wanted.size && !recall('fonts online')) return
  remember('fonts online', true)
  const there = await fonts.list(pass)
  const has = new Set(there.map(({ hash }) => hash))
  for (const hash of wanted) {
    const bytes = await readFont(hash)
    if (bytes && !has.has(hash)) await fonts.write(pass, hash, bytes)
    if (bytes || !has.has(hash)) continue
    const found = await fonts.read(pass, hash)
    if (!found || (await hashOf(found)) !== hash) continue
    await addFont(found).catch(() => {
      throw new Trouble(`A font from your ${name} could not be kept on this device, which may be full. Your recipes are up to date.`)
    })
  }
  // What cannot be read may use any of them.
  if (!sheet || Object.keys(sheet.damaged).length) return
  const used = new Set([...wanted, ...usedIn(sheet)])
  const old = there.filter(({ hash, at }) => !used.has(hash) && Date.now() - Date.parse(at) > hour)
  for (const { hash } of old) await fonts.remove(pass, hash)
  if (!wanted.size && old.length === there.length) remember('fonts online', null)
}
