// Notes: time-left.js.md
/** Such as "About 20 seconds left". */
export function timeLeft(seconds) {
  if (!Number.isFinite(seconds)) return null
  if (seconds <= 5) return 'A few seconds left'
  if (seconds <= 55) return `About ${Math.ceil(seconds / 5) * 5} seconds left`
  const minutes = Math.ceil(seconds / 60)
  return minutes === 1 ? 'About a minute left' : `About ${minutes} minutes left`
}

/** Seconds left of a download, or null while it is too early to tell. */
export const downloadLeft = (share, seconds) => (share >= 0.02 && seconds >= 2 ? (seconds / share) * (1 - share) : null)

/** How long it takes here, from the last few times. Null if it was never done. */
export const usual = (times) => (times?.length ? [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)] : null)
