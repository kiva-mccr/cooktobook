// Purpose: one sync between this device and the spreadsheet in an online storage
// service, and moving from one service to another.
//
// Rules and pitfalls:
// - Write the spreadsheet first, then the device. The other way round, a failed
//   write would make a second copy of a clash at the next try.
// - Google Sheets has no lock, so a device that read just before us can write over
//   what we wrote. Each device therefore numbers its writes in "devices", and
//   `log` remembers what was agreed at each: `first` right then, `seen` at the last
//   sync before the next write. We compare with the number that is in
//   the spreadsheet. It is noted before writing, in case the answer never comes.
// - Where the service can tell that the file has changed, write() throws Overtaken
//   and we start again.
// - After a move, the new file goes on from the old one: it takes over "devices",
//   and names the old file in "from". So a device that comes later still knows
//   what it last agreed on, and what was deleted stays deleted.
// - The old file gets a note, "moved", with what was in it then. Other devices
//   stop there. Moving back compares with that note, or all that was changed
//   since would look like a clash.
import { agreedOn, changesTo, merge, nothingSeen, onlyIn, piecesOf } from './merge.js'
import { readSheet, tabNames, trimmed, withNote, writeSheet } from './sheet.js'
import { load, update } from './store.js'
import { busy, Overtaken, SignedOut, Trouble } from './trouble.js'

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const meantime = () => new Trouble('Something else was saved at the same moment. Try again.')

/**
 * One sync with `service`. Returns { count }, or { many } when merge() wants to
 * ask first, or { moved } with the id of another service when the recipes went
 * there. `inTurn` runs the part that saves on the device.
 *
 * `follow`: another device moved the recipes here. `stay`: use this file although
 * the recipes were moved. `move`: { sheet, drive } of the service we come from.
 */
export async function syncOnce(service, pass, options = {}, tries = 3) {
  const { missing, follow, stay, move, inTurn = (work) => work() } = options
  const mine = await load()
  const { drive } = mine
  const here = drive?.service === service.id
  const account = await service.account(pass)
  if (here && drive.account !== account) throw Object.assign(new Trouble(`That is another ${service.company} account. This device is connected to ${drive.account}. Try again to choose that one, or disconnect first to switch.`), { otherAccount: service.id })

  const wrong = () => Object.assign(new Trouble(`Your recipes are not in the ${service.name} of ${account}. Try again with the account that your other device uses.`), { otherAccount: service.id })
  let found = await service.read(pass, here ? drive.file : undefined)
  if (!found && follow) throw wrong()
  if (!found) found = await service.read(pass, await service.make(pass))
  if (!found) throw busy(service.company)
  const { file } = found
  const sheet = readSheet(found.values)
  const goesOn = Boolean(drive) && (drive.file === file || sheet.from.includes(drive.file))
  if (follow && !goesOn) throw wrong()
  if (sheet.moved && !stay && !move) {
    if (goesOn) await update((latest) => (same(latest.drive, drive) ? { drive: { ...drive, moved: sheet.moved.service } } : {}))
    return { moved: sheet.moved.service }
  }

  // Moving to a file that ours goes on from: what it was then is in its note.
  const back = Boolean(move && sheet.moved && move.sheet.from.includes(file))
  const own = goesOn && !back ? drive : undefined
  const device = drive?.device ?? crypto.randomUUID().slice(0, 8)
  const number = sheet.devices[device] ?? 0
  if (move) {
    const { devices, damaged, others, added, extras } = move.sheet
    if (sheet.empty || back) Object.assign(sheet, { devices, damaged, others, added, extras })
    // What is written holds the latest of both.
    else for (const [name, there] of Object.entries(devices)) sheet.devices[name] = Math.max(there, sheet.devices[name] ?? 0)
  }
  if (move) sheet.from = [...new Set([...sheet.from, ...move.sheet.from, move.drive.file])].filter((id) => id !== file)

  let seen = null
  if (back) seen = sheet.moved.seen
  else if (own && !sheet.empty) {
    const entry = own.log.find((one) => one.number === number)
    // Another file has only what was agreed when we wrote that, or later.
    if (move) seen = entry?.first ?? null
    else seen = (number === own.writes ? own.seen : entry?.seen) ?? null
  }
  // Another file, or an emptied one: what is not in it was not deleted.
  else if (drive && !move) seen = onlyIn(sheet, drive.seen)
  const { many, state, count } = merge(mine, sheet, seen, { missing: move ? 'keep' : missing })
  if (many) return { many }

  const old = structuredClone(seen ?? nothingSeen)
  const kept = { service: service.id, file, account, device, unread: sheet.unread.map(({ key }) => key) }
  // Synced in another tab, disconnected or connected again.
  let known = drive
  const changed = (latest) => !same(latest.drive, known)
  let [writes, log] = [own?.writes ?? Math.max(number, move?.drive.writes ?? 0), (own ?? move?.drive)?.log ?? []]
  let next = writeSheet(state, sheet)
  if (sheet.moved || tabNames.some((name) => trimmed(found.values[name]) !== trimmed(next[name]))) {
    const last = Math.max(writes, number, ...log.map((entry) => entry.number)) + 1
    const agreed = agreedOn(state, [mine], old)
    log = [...log, { number: last, first: agreed, seen: agreed }].slice(-10)
    let other = false
    // At a first meeting nothing is noted: "connected" must not come too soon.
    if (own || move) {
      await update((latest) => {
        other = changed(latest)
        return other ? {} : { drive: { ...drive, log } }
      })
      known = { ...drive, log }
    }
    if (other) {
      if (move || follow) throw meantime()
      return { count: { ...count, added: 0, updated: 0, removed: 0, both: [] } }
    }
    sheet.devices = { ...sheet.devices, [device]: last }
    next = writeSheet(state, sheet)
    try {
      await service.write(pass, found, next)
    } catch (error) {
      if (!(error instanceof Overtaken)) throw error
      if (tries > 1) return syncOnce(service, pass, options, tries - 1)
      throw busy(service.company)
    }
    writes = last
  }

  let after
  await inTurn(() =>
    update((latest) => {
      if (changed(latest)) return {}
      // What was edited while we were busy stays as it is, and goes along next time.
      const { records, gone, choices, books, binders } = changesTo(state, mine)
      const [was, now] = [piecesOf(mine), piecesOf(latest)]
      const still = (...parts) => parts.every((part) => same(was[part], now[part]))
      const untouched = (key) => was.text[key] === now.text[key] && was.places[key] === now.places[key]
      const changes = {
        records: records.filter(({ key }) => untouched(key)),
        gone: gone.filter(untouched),
        ...(still('picks', 'brands', 'own') && { choices }),
        ...(still('books') && { books }),
        binders: still('binders') ? Object.fromEntries(Object.entries(binders).map(([id, binder]) => [id, binder && { ...binder, made: latest.binders[id]?.made ?? null }])) : {},
      }
      const put = new Set([...changes.gone, ...changes.records.map(({ key }) => key)])
      const held = {
        records: [...latest.records.filter(({ key }) => !put.has(key)), ...changes.records],
        choices: changes.choices ?? latest.choices,
        books: changes.books ?? latest.books,
        binders: { ...latest.binders, ...changes.binders },
      }
      const seenNow = agreedOn(state, [mine, held], old)
      for (const { key } of sheet.unread) for (const part of ['text', 'places']) old[part][key] === undefined ? delete seenNow[part][key] : (seenNow[part][key] = old[part][key])
      if (!log.some((entry) => entry.number === writes)) log = [...log, { number: writes, first: seenNow }]
      after = { ...kept, writes, seen: seenNow, log: log.map((entry) => (entry.number === writes ? { ...entry, seen: seenNow } : entry)), at: new Date().toISOString() }
      return { ...changes, drive: after }
    }),
  )
  if (!after && (move || follow)) throw meantime()
  return { count, sheet, drive: after }
}

/**
 * Moves the recipes. `from` and `to` are { service, pass }. Returns what
 * syncOnce() does, and `told`: whether the old spreadsheet now says where they
 * went.
 */
export async function moveOnce(from, to, options = {}, tries = 2) {
  // So that nothing stays behind.
  const last = await syncOnce(from.service, from.pass, options)
  if (last.many || last.moved) return last
  if (!last.drive) throw meantime()
  const [broken] = last.count.unread
  if (broken) throw new Trouble(`“${broken}” cannot be read in the spreadsheet in your ${from.service.name}. Correct it there first, or it would stay behind.`)
  const { count, drive } = await syncOnce(to.service, to.pass, { ...options, move: last })
  let told = false
  try {
    told = await leaveNote(from, last, to.service.id, tries === 1)
    if (told === null) {
      // Another device saved there just now. Go back for it.
      await update((latest) => (same(latest.drive, drive) ? { drive: { ...last.drive, log: drive.log } } : {}))
      return await moveOnce(from, to, options, tries - 1)
    }
  } catch (error) {
    if (!(error instanceof Trouble || error instanceof SignedOut || error instanceof Overtaken)) throw error
  }
  return { count: { ...count, both: [...last.count.both, ...count.both] }, told }
}

/** Gives null when there is something new in the old spreadsheet, unless it is `final`. */
async function leaveNote({ service, pass }, { sheet: then, drive }, id, final) {
  const found = await service.read(pass, drive.file)
  if (found?.file !== drive.file) return true // It is gone, so no device can use it.
  const sheet = readSheet(found.values)
  if (!final && !(same(sheet.devices, then.devices) && same(sorted(piecesOf(sheet)), sorted(drive.seen)))) return null
  await service.write(pass, found, withNote(found.values, { service: id, seen: piecesOf(sheet) }))
  return true
}
const sorted = (pieces) => Object.entries(pieces).map(([part, map]) => [part, Object.entries(map).sort(([a], [b]) => (a < b ? -1 : 1))])

