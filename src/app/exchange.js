// Purpose: one sync between this device and the spreadsheet in an online storage
// service, and moving from one service to another.
//
// Rules and pitfalls:
// - Write the spreadsheet first, then the device. The other way round, a failed
//   write would make a second copy of a clash at the next try.
// - Google Sheets has no lock, so a device that read just before us can write over
//   what we wrote. Each device therefore numbers its writes, and "devices" in the
//   spreadsheet says which write of each device is in there. `log` remembers what
//   was agreed at which numbers, and we compare with the last entry that is wholly
//   in the spreadsheet. It is noted before writing, in case the answer never comes.
// - The numbers stay with the recipes when they move or a file is made anew, so
//   this also works between files. There, only what was agreed at first counts
//   (`first`): edits by hand have no number, and may not be in the other file.
// - `drive.devices` are the numbers that this device holds itself. What we write
//   has them too. Never claim more, or the other device drops its edit.
// - Where the service can tell that the file has changed, write() throws Overtaken
//   and we start again.
// - The old file gets a note, "moved". Other devices stop there. It also says what
//   was in the file then, so that edits by hand are found when moving back.
// - Columns that people added go along only to a new file or on the way back.
import { agreedOn, changesTo, merge, nothingSeen, piecesOf } from './merge.js'
import { readSheet, tabNames, trimmed, withNote, writeSheet } from './sheet.js'
import { load, update } from './store.js'
import { busy, Overtaken, SignedOut, Trouble } from './trouble.js'

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const kept = 30 // how many entries of the log
/** Whether numbers `a` have everything that `b` has. */
const covers = (a, b) => Object.entries(b).every(([id, number]) => (a[id] ?? 0) >= number)
const highest = (...all) => {
  const top = {}
  for (const [id, number] of all.flatMap((one) => Object.entries(one))) top[id] = Math.max(top[id] ?? 0, number)
  return top
}
/** Whether some device wrote both. */
const related = (sheet, drive) => Object.keys(sheet.devices).some((id) => id in drive.devices)
const meantime = () => new Trouble('Something else was saved at the same moment. Try again.')

/**
 * One sync with `service`. Returns { count }, or { many } when merge() wants to
 * ask first, or { moved, to } with the id of another service and the file there
 * when the recipes went there. `inTurn` runs the part that saves on the device.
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
  if (follow && !related(sheet, drive)) throw wrong()
  if (sheet.moved && !stay && !move) {
    if (drive) await update((latest) => (same(latest.drive, drive) ? { drive: { ...drive, moved: sheet.moved.service } } : {}))
    return { moved: sheet.moved.service, to: sheet.moved.file }
  }

  const device = drive?.device ?? crypto.randomUUID().slice(0, 8)
  // Moving back to where all that was written came along with us.
  const back = Boolean(move && sheet.moved?.seen && related(sheet, drive) && covers(drive.devices, sheet.devices))
  if (move && (sheet.empty || back)) {
    const { damaged, others, added, extras } = move.sheet
    Object.assign(sheet, { damaged, others, added, extras })
  }
  const base = sheet.empty ? undefined : drive?.log.findLast((entry) => Object.keys(entry.devices).length && covers(sheet.devices, entry.devices))
  const seen = (back ? sheet.moved.seen : here && drive.file === file ? base?.seen : base?.first) ?? null
  const { many, state, count } = merge(mine, sheet, seen, { missing })
  if (many) return { many }

  const old = structuredClone(seen ?? nothingSeen)
  const untold = move ? { service: drive.service, file: drive.file } : here ? drive.untold : undefined
  const facts = { service: service.id, file, account, device, ...(untold && { untold }), unread: sheet.unread.map(({ key }) => key) }
  // Synced in another tab, disconnected or connected again.
  let known = drive
  const changed = (latest) => !same(latest.drive, known)
  // The device that stays behind will need this when it joins the others.
  let log = (drive?.log ?? []).map((entry) => (stay && sheet.moved && entry === base ? { ...entry, keep: true } : entry))
  const add = (entry) => (log = [...log, entry].filter((one, i, { length }) => one.keep || i >= length - kept))
  let next = writeSheet(state, sheet)
  let wrote = false
  if (sheet.moved || tabNames.some((name) => trimmed(found.values[name]) !== trimmed(next[name]))) {
    const last = Math.max(0, ...[sheet, ...log].map(({ devices }) => devices[device] ?? 0)) + 1
    sheet.devices = { ...highest(sheet.devices, drive?.devices ?? {}), [device]: last }
    const agreed = agreedOn(state, [mine], old)
    add({ devices: sheet.devices, first: agreed, seen: agreed })
    let other = false
    // At a first meeting nothing is noted: "connected" must not come too soon.
    if (drive) {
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
    next = writeSheet(state, sheet)
    try {
      await service.write(pass, found, next)
    } catch (error) {
      if (!(error instanceof Overtaken)) throw error
      if (tries > 1) return syncOnce(service, pass, options, tries - 1)
      throw busy(service.company)
    }
    wrote = true
  }

  let after
  await inTurn(() =>
    update((latest) => {
      if (changed(latest)) return {}
      // What was edited while we were busy stays as it is, and goes along next time.
      const { records, gone, choices, books, binders, friends, shares, styles, wears } = changesTo(state, mine)
      const [was, now] = [piecesOf(mine), piecesOf(latest)]
      const still = (...parts) => parts.every((part) => same(was[part], now[part]))
      const untouched = (key) => was.text[key] === now.text[key] && was.places[key] === now.places[key]
      const changes = {
        records: records.filter(({ key }) => untouched(key)),
        gone: gone.filter(untouched),
        ...(still('picks', 'brands', 'own') && { choices }),
        ...(still('books') && { books }),
        ...(still('friends') && { friends }),
        ...(still('shares') && { shares }),
        ...(still('styles') && { styles }),
        ...(still('wears') && { wears }),
        binders: still('binders') ? Object.fromEntries(Object.entries(binders).map(([id, binder]) => [id, binder && { ...binder, made: latest.binders[id]?.made ?? null }])) : {},
      }
      const put = new Set([...changes.gone, ...changes.records.map(({ key }) => key)])
      const held = {
        records: [...latest.records.filter(({ key }) => !put.has(key)), ...changes.records],
        choices: changes.choices ?? latest.choices,
        books: changes.books ?? latest.books,
        friends: changes.friends ?? latest.friends,
        shares: changes.shares ?? latest.shares,
        styles: changes.styles ?? latest.styles,
        wears: changes.wears ?? latest.wears,
        binders: { ...latest.binders, ...changes.binders },
      }
      const seenNow = agreedOn(state, [mine, held], old)
      for (const { key } of sheet.unread) for (const part of ['text', 'places']) old[part][key] === undefined ? delete seenNow[part][key] : (seenNow[part][key] = old[part][key])
      const { devices } = sheet
      const entry = log.at(-1)
      if (wrote) log = [...log.slice(0, -1), { ...entry, first: seenNow, seen: seenNow }]
      else if (same(entry?.devices, devices)) log = [...log.slice(0, -1), { ...entry, seen: seenNow }]
      else add({ devices, first: seenNow, seen: seenNow })
      const whole = changes.records.length === records.length && changes.gone.length === gone.length && still('picks', 'brands', 'own', 'books', 'binders', 'friends', 'shares', 'styles', 'wears')
      after = { ...facts, devices: whole ? devices : drive?.devices ?? {}, seen: seenNow, log, at: new Date().toISOString() }
      return { ...changes, drive: after }
    }),
  )
  if (!after && (move || follow)) throw meantime()
  return { count, sheet, drive: after }
}

/**
 * Moves the recipes. `from` and `to` are { service, pass }. Returns what
 * syncOnce() does, and `told`: whether the old spreadsheet now says where they
 * went. Of { many }, `old` says that it is about the old spreadsheet, and must be
 * given back with the answer.
 */
export async function moveOnce(from, to, options = {}, tries = 2) {
  // So that nothing stays behind.
  const { missing, old, ...rest } = options
  const last = await syncOnce(from.service, from.pass, { ...rest, missing: old && missing })
  if (last.many) return { ...last, old: true }
  if (last.moved) return last
  if (!last.drive) throw meantime()
  const [broken] = last.count.unread
  if (broken) throw new Trouble(`“${broken}” cannot be read in the spreadsheet in your ${from.service.name}. Correct it there first, or it would stay behind.`)
  const { many, count, drive, sheet } = await syncOnce(to.service, to.pass, { ...rest, missing: old ? undefined : missing, move: last })
  if (many) return { many }
  let told = false
  try {
    told = await leaveNote(from, last, drive, tries === 1)
    if (told === null) {
      // Another device saved there just now. Go back for it.
      await update((latest) => (same(latest.drive, drive) ? { drive: { ...last.drive, log: drive.log } } : {}))
      return await moveOnce(from, to, options, tries - 1)
    }
  } catch (error) {
    if (!(error instanceof Trouble || error instanceof SignedOut || error instanceof Overtaken)) throw error
  }
  return { count: { ...count, both: [...last.count.both, ...count.both] }, told, sheet }
}

/** Leaves the note later, when it did not work at once. Returns whether it is there now. */
export async function tellOld(service, pass) {
  const { drive } = await load()
  if (drive?.untold?.service !== service.id) return false
  return leaveNote({ service, pass }, { drive: drive.untold }, drive, true)
}

/** Gives null when there is something new in the old spreadsheet, unless it is `final`. */
async function leaveNote({ service, pass }, { sheet: then, drive: was }, now, final) {
  const found = await service.read(pass, was.file)
  const sheet = found && readSheet(found.values)
  // Without the file, no device can use it.
  if (sheet && related(sheet, now) && !(sheet.moved?.service === now.service)) {
    const known = then && same(sheet.devices, then.devices) && same(sorted(piecesOf(sheet)), sorted(was.seen))
    if (!known && !final) return null
    await service.write(pass, found, withNote(found.values, { service: now.service, file: now.file, ...(known && { seen: was.seen }) }))
  }
  await update(({ drive }) => {
    const { untold, ...rest } = drive ?? {}
    return untold && same(untold, now.untold) ? { drive: rest } : {}
  })
  return true
}
const sorted = (pieces) => Object.entries(pieces).map(([part, map]) => [part, Object.entries(map).sort(([a], [b]) => (a < b ? -1 : 1))])
