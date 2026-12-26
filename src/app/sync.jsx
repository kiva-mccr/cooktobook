// Purpose: Google Drive on the screen: when to sync, the Connect page, the button
// in the top bar and what is said about it.
//
// Rules and pitfalls:
// - Google's window may only open on a tap, so nothing here opens it by itself.
//   While signed in, changes go along shortly after they are saved.
// - The pass from Google is kept for this tab only, and never with the recipes.
// - One sync at a time, also with a second tab open.
import { useEffect, useRef, useState } from 'preact/hooks'
import { askGoogle, linkToSheet, loadGoogle, SignedOut, syncOnce } from './drive.js'
import { waiting } from './merge.js'
import { Trouble } from './sheet.js'
import { save } from './store.js'

const slot = 'google pass'
function readPass() {
  try {
    const pass = JSON.parse(sessionStorage.getItem(slot))
    return pass?.until > Date.now() ? pass : null
  } catch {
    return null
  }
}
const alone = (work) => (navigator.locks ? navigator.locks.request('cooktobook drive', work) : work())

function outcome({ added, updated, removed, both, unread }, quiet) {
  const news = [added && `${added} added`, updated && `${updated} updated`, removed && `${removed} removed`].filter(Boolean).join(', ')
  const clash = both.length === 1 ? `“${both[0]}” was changed in two places, so both versions are kept.` : both.length > 1 ? `${both.length} recipes were changed in two places, so both versions are kept.` : ''
  return [news && `From your Google Drive: ${news}.`, clash, unread.length > 0 && !quiet && `${unread.map((title) => `“${title}”`).join(', ')} cannot be read in the spreadsheet, and will not sync until you correct it there.`].filter(Boolean).join(' ')
}

/**
 * `data` is what is saved, `refresh` loads it again, `inTurn` runs work that
 * saves, `tell` and `fail` show a message.
 */
export function useDrive({ data, refresh, inTurn, tell, fail }) {
  const [pass, setPass] = useState(readPass)
  const [busy, setBusy] = useState(false)
  const [many, setMany] = useState(0)
  const running = useRef(false)
  const last = useRef(0)
  const otherAccount = useRef(false)
  const stuck = useRef({ left: 0, times: 0 })
  const drive = data?.drive
  const left = data && drive ? waiting(data, drive) : 0

  function keepPass(next) {
    setPass(next)
    try {
      next ? sessionStorage.setItem(slot, JSON.stringify(next)) : sessionStorage.removeItem(slot)
    } catch {}
  }

  /** `quiet`: nobody asked, so only say it when something arrived or went wrong. */
  async function run(with_, { quiet, missing, first } = {}) {
    if (running.current) return
    running.current = true
    last.current = Date.now()
    setBusy(true)
    try {
      const { many, count } = await alone(() => syncOnce(with_.token, { missing, inTurn }))
      setMany(many ?? 0)
      if (many) return
      await refresh()
      const said = outcome(count, quiet)
      if (said || !quiet) tell(first ? `Connected. ${said || 'Your recipes are in your Google Drive.'}` : said || 'Synced. Everything is up to date.')
      return true
    } catch (error) {
      if (error instanceof SignedOut) {
        keepPass(null)
        if (!quiet) fail('Google ended the connection. Tap Sync to connect again.')
      } else {
        if (error.otherAccount) {
          otherAccount.current = true
          keepPass(null)
        }
        if (!(quiet && error.passes)) fail(error instanceof Trouble ? error.message : 'Syncing did not work. Your recipes are safe on this device.')
      }
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  // Straight from a tap, with nothing awaited before askGoogle().
  async function sync(missing) {
    if (running.current) return
    if (pass?.until > Date.now()) return run(pass, { missing })
    try {
      const next = await askGoogle(drive?.account, { choose: !drive || otherAccount.current })
      if (!next) return tell('Nothing was changed.')
      otherAccount.current = false
      keepPass(next)
      return await run(next, { first: !drive, missing })
    } catch (error) {
      fail(error instanceof Trouble ? error.message : 'Google did not sign you in. Try again.')
    }
  }

  async function disconnect() {
    keepPass(null)
    setMany(0)
    await inTurn(() => save({ drive: null }))
    await refresh()
    tell('Disconnected. Your recipes stay on this device, and the spreadsheet stays in your Drive.')
  }

  useEffect(() => {
    if (drive && !pass) loadGoogle().catch(() => {})
  }, [!drive, !pass])
  useEffect(() => {
    if (!pass) return
    const timer = setTimeout(() => keepPass(null), pass.until - Date.now())
    return () => clearTimeout(timer)
  }, [pass])
  useEffect(() => {
    if (!drive || !pass || many || !left) return
    // Soon after a change, and ever less often when that does not help.
    stuck.current = { left, times: stuck.current.left === left ? stuck.current.times + 1 : 0 }
    const pause = Math.min(10000 * 2 ** Math.max(0, stuck.current.times - 3), 600000)
    const timer = setTimeout(() => run(pass, { quiet: true }), Math.max(1500, last.current + pause - Date.now()))
    return () => clearTimeout(timer)
  }, [data, pass, many])
  // Back in the app: see whether another device changed something.
  useEffect(() => {
    if (!drive || !pass) return
    const look = () => document.visibilityState === 'visible' && !many && Date.now() - Math.max(last.current, Date.parse(drive.at)) > 60000 && run(pass, { quiet: true })
    look()
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
  }, [drive?.at, pass, many])

  return { on: Boolean(drive), signedIn: Boolean(pass), drive, busy, left, many, sync: () => sync(), disconnect, answer: sync }
}

export function SyncButton({ drive: { signedIn, busy, left, sync } }) {
  const done = signedIn && !left
  return (
    <button class="btn cloud" onClick={sync} aria-label={busy ? 'Syncing' : done ? 'Synced' : left ? `Sync now, ${left} waiting` : 'Sync now'}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
        <path d="M7 18.5h10a4 4 0 0 0 .7-7.9A6 6 0 0 0 6.2 9.4 4.6 4.6 0 0 0 7 18.5Z" />
        {done && !busy && <path d="m9.3 13.2 2 2 3.6-3.8" />}
      </svg>
      <span class="word">{busy ? 'Syncing' : done ? 'Synced' : 'Sync'}</span>
      {!busy && left > 0 && <span>{left}</span>}
    </button>
  )
}

const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
export const lastSync = ({ signedIn, left, drive }) => (signedIn && !left ? 'Up to date.' : `Last synced ${day.format(new Date(drive.at))}.`)
export const SheetLink = ({ drive }) => <a class="btn" href={linkToSheet(drive.drive.file)} target="_blank" rel="noopener">Open the spreadsheet</a>

/** Asks before many recipes are taken off this device. */
export function ManyGone({ drive: { many, busy, answer } }) {
  return (
    <p class="trouble" role="alert">
      {many} recipes are gone or empty in the spreadsheet.{' '}
      <button disabled={busy} onClick={() => answer('keep')}>Put mine back there</button>{' '}
      <button disabled={busy} onClick={() => answer('take')}>Change them here too</button>
    </p>
  )
}

export function Connect({ drive, onDone }) {
  useEffect(() => void loadGoogle().catch(() => {}), [])
  return (
    <>
      <h1>Keep your recipes in Google Drive</h1>
      <ul class="points">
        <li>Your recipes go into one spreadsheet in your own Drive, and to every device you connect.</li>
        <li>CookToBook can only open files it made itself. It cannot see anything else in your Drive.</li>
        <li>This device keeps its own copy, so everything still works offline.</li>
        <li>Google ends the connection after about an hour. After that, one tap on “Sync” brings it back.</li>
      </ul>
      <div class="row">
        <button class="btn go" disabled={drive.busy} onClick={async () => (await drive.sync()) && onDone()}>{drive.busy ? 'Connecting…' : 'Continue with Google'}</button>
        <a class="btn plain" href="#recipes">Not now</a>
      </div>
    </>
  )
}
