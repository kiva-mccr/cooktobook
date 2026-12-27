// Notes: sync.jsx.md
import { useEffect, useRef, useState } from 'preact/hooks'
import { moveOnce, syncOnce, tellOld } from './exchange.js'
import { carryFonts } from './font-files.js'
import { publish, startShare, stopShare } from './friends.js'
import { waiting } from './merge.js'
import { backFrom, nameOf, serviceOf, services } from './services.js'
import { load, save } from './store.js'
import { messageOf, SignedOut } from './trouble.js'

const notSignedIn = 'Signing in did not work. Try again.'

const alone = (work) => (navigator.locks ? navigator.locks.request('cooktobook drive', work) : work())

function outcome({ added, updated, removed, both, unread }, name, quiet) {
  const news = [added && `${added} added`, updated && `${updated} updated`, removed && `${removed} removed`].filter(Boolean).join(', ')
  const clash =
    both.length === 1
      ? `“${both[0]}” was changed in two places, so both versions are kept.`
      : both.length > 1
        ? `${both.length} recipes were changed in two places, so both versions are kept.`
        : ''
  return [
    news && `From your ${name}: ${news}.`,
    clash,
    unread.length > 0 &&
      !quiet &&
      `${unread.map((title) => `“${title}”`).join(', ')} cannot be read in the spreadsheet, and will not sync until you correct it there.`,
  ]
    .filter(Boolean)
    .join(' ')
}

/**
 * `data` is what is saved, `refresh` loads it again, `inTurn` runs work that
 * saves, `tell` and `fail` show a message.
 */
export function useDrive({ data, refresh, inTurn, tell, fail }) {
  const [, redraw] = useState(0)
  const [busy, setBusy] = useState(false)
  const [many, setMany] = useState(0)
  const running = useRef(false)
  const last = useRef(0)
  const otherAccount = useRef(null)
  const asked = useRef() // what `many` is about
  const [refused, setRefused] = useState(null) // { id, to }: from there the recipes moved on
  const stuck = useRef({ left: 0, times: 0 })
  const drive = data?.drive
  const service = serviceOf(drive?.service)
  const pass = service?.pass()
  const signedIn = Boolean(pass)
  const moved = drive?.moved
  // Friends may still see how a book was, or a font is not there yet: how many times that failed.
  const [behind, setBehind] = useState(0)
  const left = (data && drive ? waiting(data, drive) : 0) + (behind ? 1 : 0)

  function keep(one, pass) {
    one.keep(pass)
    redraw((n) => n + 1)
  }
  const letGo = (one) => {
    const pass = one.pass()
    keep(one, null)
    if (pass) one.leave?.(pass).catch(() => {}) // Offline: the user can end it at the service.
  }

  /** Syncs with `one` the way `plan` says. Null when another tab changed something meanwhile. */
  const reach = (one, { what, old }, missing) =>
    alone(async () => {
      // While we waited, another tab may have moved or disconnected.
      const latest = (await load()).drive
      if (latest?.device !== drive?.device || latest?.file !== drive?.file) return null
      // A tab that slept may wake after the time is up.
      for (const each of what === 'move' ? [service, one] : [one]) if (!each.pass()) throw new SignedOut(each.id)
      // Friends links cannot come along.
      if (what === 'move' && service.sharing)
        for (const id of Object.keys((await load()).shares)) await stopShare(service, service.pass(), id)
      if (what === 'move') return moveOnce({ service, pass: service.pass() }, { service: one, pass: one.pass() }, { missing, old, inTurn })
      const options = { missing, inTurn, follow: what === 'follow', stay: what === 'stay' }
      const first = await syncOnce(one, one.pass(), options)
      // They came back to where this device still is.
      const came = what === 'follow' && first.moved === drive?.service
      if (came && first.to === drive.file && signedIn) return syncOnce(service, pass, { missing, inTurn, stay: true })
      return came ? { ...first, elsewhere: true } : first
    })
  /** Brings friends links and fonts up to date. Returns the books whose link is gone. */
  const tellFriends = (one, { after, sheet, fontTrouble }) =>
    alone(async () => {
      // Disconnected or moved in another tab.
      const latest = (await load()).drive
      if (latest?.service !== one.id || latest.moved || !(one.sharing || one.fonts)) return []
      setBehind((n) => n + 1)
      await after?.(one, one.pass())
      const again = after && (await syncOnce(one, one.pass(), { inTurn }))
      const gone = !one.sharing ? [] : await publish(one, one.pass(), { unsure: Object.keys((again?.sheet ?? sheet).badShares).length > 0 })
      if (fontTrouble) throw fontTrouble
      setBehind(0)
      return gone
    })
  /**
   * Does what was asked: { what, to }, where `what` is sync, connect, follow,
   * stay or move, and `to` the id of a service. `quiet`: nobody asked, so only say it
   * when something arrived or went wrong. `after` is done once it has synced, and
   * `done` said when that worked.
   */
  async function run(plan, { quiet, missing, after, done: instead } = {}) {
    if (running.current) return
    running.current = true
    last.current = Date.now()
    setBusy(true)
    const { what, to } = plan
    const one = serviceOf(to)
    let fontTrouble
    try {
      const result = await reach(one, plan, missing)
      // Before anything is shown, or a page in a new style would miss its font.
      if (one.fonts && result?.sheet) await alone(() => carryFonts(one, one.pass(), result.sheet)).catch((error) => (fontTrouble = error))
      if (!result) {
        await refresh()
        if (!quiet) tell('This was changed in another tab. Look again.')
        return
      }
      asked.current = { ...plan, old: result.old }
      setMany(result.many ?? 0)
      if (result.many) return
      await refresh()
      if (result.moved) {
        if (result.elsewhere)
          fail(
            `Your recipes are in another spreadsheet in ${nameOf(result.moved)} now. Disconnect here, then connect ${nameOf(result.moved)} with the account that your other device uses.`,
          )
        else if (what !== 'sync') fail(`Your recipes have moved from there to ${nameOf(result.moved)}. Connect that instead.`)
        if (one !== service) letGo(one)
        if (!service) setRefused({ id: to, to: result.moved })
        return
      }
      setRefused(null)
      if (service && one !== service && (what !== 'move' || result.told)) letGo(service)
      const stopped = await tellFriends(one, { after, sheet: result.sheet, fontTrouble }).finally(() => after && refresh())
      if (stopped.length) {
        await refresh()
        fail(
          `The friends link to ${stopped.map((name) => `“${name}”`).join(', ')} no longer works, because its file is gone from your ${one.name}. You can make a new link.`,
        )
        return true
      }
      if (instead) return (tell(instead), true)
      const said = outcome(result.count, one.name, quiet)
      const done = { connect: 'Connected.', follow: 'Connected.', stay: !service && 'Connected.', move: 'Moved.' }[what]
      const untold = what === 'move' && !result.told ? `Your other devices could not be told, so choose “Move here” on them too.` : ''
      if (said || !quiet)
        tell(
          done
            ? [done, said || `Your recipes are in your ${one.name}.`, untold].filter(Boolean).join(' ')
            : said || 'Synced. Everything is up to date.',
        )
      const before = serviceOf(result.drive?.untold?.service)
      if (before?.pass() && what !== 'move' && (await alone(() => tellOld(before, before.pass())).catch(() => false)))
        (letGo(before), await refresh())
      return true
    } catch (error) {
      wentWrong(error, 'Syncing did not work. Your recipes are safe on this device.', quiet)
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  function wentWrong(error, usual, quiet) {
    if (error instanceof SignedOut) {
      const out = serviceOf(error.message)
      keep(out, null)
      if (!quiet) fail(`${out.company} ended the connection. Try again to sign in there.`)
      return
    }
    if (error.otherAccount) {
      otherAccount.current = error.otherAccount
      keep(serviceOf(error.otherAccount), null)
    }
    if (!(quiet && error.passes)) fail(messageOf(error, usual))
  }

  /** Makes a friends link. It syncs first: another device may have made one. */
  const share = (id, options) =>
    run({ what: 'sync', to: service.id }, { after: (one, pass) => startShare(one, pass, id, options), done: 'Your friends link is ready.' })
  /** Turns it off, also when syncing has to wait. */
  async function unshare(id) {
    if (running.current) return
    running.current = true
    setBusy(true)
    try {
      await alone(() => stopShare(service, pass, id))
      await refresh()
      tell('The link is off. Only you can see this book now.')
    } catch (error) {
      wentWrong(error, 'The link could not be turned off. Try again.')
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  /** Signs in where it is needed, then runs. Straight from a tap, with nothing awaited before signIn(). */
  async function start(plan, missing) {
    if (running.current) return
    try {
      for (const one of new Set([...(plan.what === 'move' ? [service] : []), serviceOf(plan.to)])) {
        if (one.pass()) continue
        const next = await one.signIn({
          account: one === service ? drive.account : undefined,
          choose: otherAccount.current === one.id,
          then: plan,
        })
        if (next === 'leaving') return
        if (!next) return tell('Nothing was changed.')
        otherAccount.current = null
        keep(one, next)
      }
      return await run(plan, { missing })
    } catch (error) {
      fail(messageOf(error, notSignedIn))
    }
  }

  async function disconnect() {
    const linked = Object.keys(data.shares).length > 0
    letGo(service)
    const before = serviceOf(drive.untold?.service)
    if (before) letGo(before)
    setMany(0)
    await alone(() => inTurn(() => save({ drive: null, shares: {} })))
    await refresh()
    tell(
      `Disconnected. Your recipes stay on this device, and the spreadsheet stays in your ${service.name}.${linked ? ' Your friends links keep working. Connect again to change them or turn them off.' : ''}`,
    )
  }

  // Read while the page is first drawn. Later, clearing the address could undo a tap.
  const [back] = useState(() => {
    const answer = backFrom()
    answer.catch(() => {}) // It is dealt with below, once the recipes are loaded.
    return { answer, done: false }
  })
  useEffect(() => {
    if (!data || back.done) return
    back.done = true
    back.answer
      .then((answer) => {
        if (!answer) return
        if (!answer.pass) return tell('Nothing was changed.')
        otherAccount.current = null
        keep(answer.service, answer.pass)
        const plan = answer.then
        // Meanwhile something else may have been done in another tab.
        const fits = {
          connect: !service,
          sync: drive?.service === plan.to,
          stay: !service || service.id === plan.to,
          follow: moved === plan.to,
          move: service && service.id !== plan.to,
        }[plan.what]
        if (!fits) return answer.service !== service && letGo(answer.service)
        if (plan.what === 'move' && !(service.pass() && serviceOf(plan.to).pass()))
          return fail(`Connected to ${answer.service.name}. Choose “Move here” once more to go on.`)
        return run(plan)
      })
      .catch((error) => fail(messageOf(error, notSignedIn)))
  }, [data])
  useEffect(() => {
    if (service && !signedIn) service.prepare?.().catch(() => {})
  }, [service, signedIn])
  useEffect(() => {
    if (!pass?.until) return
    const timer = setTimeout(() => redraw((n) => n + 1), pass.until - Date.now() + 1)
    return () => clearTimeout(timer)
  }, [pass?.until])
  const ready = signedIn && !many && !moved
  const quietly = () => run({ what: 'sync', to: service.id }, { quiet: true })
  useEffect(() => {
    if (!ready || !left) return
    // Soon after a change, and ever less often when that does not help.
    stuck.current = { left, times: stuck.current.left === left ? stuck.current.times + 1 : 0 }
    const pause = Math.min(10000 * 2 ** Math.max(0, stuck.current.times - 3), 600000)
    const timer = setTimeout(quietly, Math.max(1500, last.current + pause - Date.now()))
    return () => clearTimeout(timer)
  }, [data, ready, behind])
  // Back in the app: see whether another device changed something.
  useEffect(() => {
    if (!ready) return
    const look = () =>
      document.visibilityState === 'visible' && Date.now() - Math.max(last.current, Date.parse(drive.at)) > 60000 && quietly()
    look()
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
  }, [drive?.at, ready])

  return {
    on: Boolean(service),
    linked: Object.keys(data?.shares ?? {}).length > 0,
    service,
    signedIn,
    drive,
    busy,
    left,
    many,
    moved,
    refused,
    sync: () => start({ what: 'sync', to: service.id }),
    go: (what, to) => start({ what, to }),
    disconnect,
    share,
    unshare,
    answer: (missing) => start(asked.current, missing),
  }
}

export const Cloud = ({ done }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.9"
    stroke-linejoin="round"
    stroke-linecap="round"
    aria-hidden="true"
  >
    <path d="M7 18.5h10a4 4 0 0 0 .7-7.9A6 6 0 0 0 6.2 9.4 4.6 4.6 0 0 0 7 18.5Z" />
    {done && <path d="m9.3 13.2 2 2 3.6-3.8" />}
  </svg>
)

export function SyncButton({ drive: { signedIn, busy, left, sync } }) {
  const done = signedIn && !left
  return (
    <button
      class="btn cloud"
      onClick={sync}
      aria-label={busy ? 'Syncing' : done ? 'Synced' : left ? `Sync now, ${left} waiting` : 'Sync now'}
    >
      <Cloud done={done && !busy} />
      <span class="word">{busy ? 'Syncing' : done ? 'Synced' : 'Sync'}</span>
      {!busy && left > 0 && <span>{left}</span>}
    </button>
  )
}

const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const stateOf = ({ signedIn, left, drive }) =>
  left
    ? `${left === 1 ? '1 change is' : `${left} changes are`} not there yet.`
    : signedIn
      ? 'Up to date.'
      : `Last synced ${day.format(new Date(drive.at))}.`

/** Asks before many recipes are taken off this device. */
export function ManyGone({ drive: { many, busy, answer } }) {
  return (
    <p class="trouble" role="alert">
      {many} recipes are gone or empty in the spreadsheet.{' '}
      <button disabled={busy} onClick={() => answer('keep')}>
        Put mine back there
      </button>{' '}
      <button disabled={busy} onClick={() => answer('take')}>
        Change them here too
      </button>
    </p>
  )
}

/** Said on the list when another device moved the recipes. */
export function Moved({ drive }) {
  const to = serviceOf(drive.moved)
  return (
    <div class="moved row split">
      <span>Another device moved your recipes to {nameOf(drive.moved)}.</span>
      <div class="row">
        {to && (
          <button class="btn" disabled={drive.busy} onClick={() => drive.go('follow', to.id)}>
            Connect {to.name}
          </button>
        )}
        <a class="btn plain" href="#places">
          Choose where
        </a>
      </div>
    </div>
  )
}

export const RestoreBackup = ({ onOpen }) => (
  <label class="btn plain">
    Restore a backup
    <input
      type="file"
      accept=".json,application/json"
      onChange={(e) => (e.target.files[0] && onOpen(e.target.files[0]), (e.target.value = ''))}
    />
  </label>
)

/** The page where a service is connected, changed or disconnected, and where backups are saved and restored. */
export function Places({ drive, onDone, onSaveCopy, onOpenCopy }) {
  const [asking, setAsking] = useState(null) // the service to move to
  const yes = useRef()
  const buttons = useRef({})
  const { service, busy, moved, refused } = drive
  useEffect(() => {
    for (const one of services) one.prepare?.().catch(() => {})
  }, [])
  useEffect(() => void (asking && yes.current?.focus()), [asking])
  const untold = serviceOf(drive.drive?.untold?.service)
  const act = async (what, to) => {
    if (await drive.go(what, to)) onDone()
    setAsking(null)
  }
  const no = () => (setTimeout(() => buttons.current[asking]?.focus()), setAsking(null))
  return (
    <>
      <div class="title">
        <h1>Where your recipes are kept</h1>
        <p class="narrow">
          Always on this device, so everything works offline and without an account.
          {services.length > 0 && ' Add your own online storage to have them on your other devices too.'}
        </p>
      </div>
      <ul class="places">
        {services.map((one) => {
          const { id, name } = one
          if (one === service) {
            return (
              <li key={id} class="here">
                <h2>{name}</h2>
                <p>
                  {moved
                    ? `Another device moved your recipes to ${nameOf(moved)}.`
                    : `Your recipes are here (${drive.drive.account}). ${stateOf(drive)}`}
                </p>
                {untold && untold !== service && (
                  <p>{untold.name} could not be told that your recipes moved. Choose “Move here” on your other devices too.</p>
                )}
                <div class="row">
                  {moved && (
                    <button class="btn" disabled={busy} onClick={() => act('stay', id)}>
                      Keep using {name} here
                    </button>
                  )}
                  <a class="btn" href={one.link(drive.drive.file)} target="_blank" rel="noopener">
                    Open the spreadsheet
                  </a>
                  <button class="btn plain" disabled={busy} onClick={drive.disconnect}>
                    Disconnect
                  </button>
                </div>
              </li>
            )
          }
          if (asking === id) {
            return (
              <li key={id} class="asking" role="group" aria-labelledby="move" onKeyDown={(e) => e.key === 'Escape' && no()}>
                <h2 id="move">Move to {name}?</h2>
                <p>
                  Your recipes go to {name}, and your other devices will ask to connect there too. The spreadsheet in {service?.name} stays
                  as it is, but no longer changes.{drive.linked && ' Your friends links stop working.'}
                </p>
                <div class="row">
                  <button class="btn go" ref={yes} disabled={busy} onClick={() => act('move', id)}>
                    {busy ? 'Moving…' : 'Move'}
                  </button>
                  <button class="btn plain" disabled={busy} onClick={no}>
                    Cancel
                  </button>
                </div>
              </li>
            )
          }
          return (
            <li key={id}>
              <h2>{name}</h2>
              <p>{refused?.id === id ? `Your recipes moved from there to ${nameOf(refused.to)}.` : one.stays}</p>
              {refused?.id === id ? (
                <button class="btn" disabled={busy} onClick={() => act('stay', id)}>
                  Use this one anyway
                </button>
              ) : !service || moved === id ? (
                <button
                  class={moved ? 'btn go' : 'btn'}
                  disabled={busy}
                  aria-label={`Connect ${name}`}
                  onClick={() => act(service ? 'follow' : 'connect', id)}
                >
                  {busy ? 'Connecting…' : 'Connect'}
                </button>
              ) : (
                !moved && (
                  <button
                    class="btn"
                    disabled={busy}
                    ref={(el) => (buttons.current[id] = el)}
                    aria-label={`Move to ${name}`}
                    onClick={() => setAsking(id)}
                  >
                    Move here
                  </button>
                )
              )}
            </li>
          )
        })}
        <li>
          <h2>Backup file</h2>
          <p>All your books and recipes in one file, to keep somewhere safe.</p>
          <div class="row">
            <button class="btn" onClick={onSaveCopy}>
              Save a backup
            </button>
            <RestoreBackup onOpen={onOpenCopy} />
          </div>
        </li>
      </ul>
      {services.length > 0 && (
        <ul class="points">
          <li>Your recipes go into one spreadsheet that belongs to you.</li>
          <li>Crumbmark sees only the file it made, nothing else you keep there.</li>
          <li>You can move or disconnect at any time. Your recipes stay on this device, and the spreadsheet stays where it is.</li>
        </ul>
      )}
    </>
  )
}
