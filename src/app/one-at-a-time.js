// Notes: one-at-a-time.js.md
/** Runs `work`, unless what `busy` (a ref) belongs to is still going on. */
export async function oneAtATime(busy, work) {
  if (busy.current) return false
  busy.current = true
  try {
    return await work()
  } finally {
    busy.current = false
  }
}
