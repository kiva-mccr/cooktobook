// Notes: cooking.js.md
import { useEffect, useState } from 'preact/hooks'
import { recall, remember } from './remember.js'

const slot = 'cooking'
const halfDay = 12 * 60 * 60 * 1000

/** Where someone was in cooking this recipe: { size, typedSize, done }, or null. */
export function whereWas(id) {
  const was = recall(slot)
  return was?.id === id && Date.now() - was.at < halfDay ? was : null
}
export const cookingAt = (id, now) => remember(slot, { ...now, id, at: Date.now() })
export const doneCooking = () => remember(slot, null)

/** Keeps the screen on while `on`. Returns whether the browser does so. */
export function useAwake(on) {
  const [awake, setAwake] = useState(false)
  useEffect(() => {
    if (!on || !navigator.wakeLock) return
    let lock
    let left = false
    const ask = async () => {
      if (left || document.visibilityState !== 'visible') return
      try {
        const got = await navigator.wakeLock.request('screen')
        if (left) return got.release()
        lock = got
        got.addEventListener('release', () => !left && lock === got && setAwake(false))
        setAwake(true)
      } catch {
        // Such as when the battery is low.
        if (!left) setAwake(false)
      }
    }
    ask()
    document.addEventListener('visibilitychange', ask)
    return () => {
      left = true
      document.removeEventListener('visibilitychange', ask)
      lock?.release().catch(() => {})
      setAwake(false)
    }
  }, [on])
  return awake
}
