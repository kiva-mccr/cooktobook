// Notes: trouble.js.md
/** Something the user can understand and mend. `passes`: it may end by itself. */
export class Trouble extends Error {}
/** The service no longer lets us in. The message is its id. */
export class SignedOut extends Error {}
/** The file was changed since we read it, so nothing was written. */
export class Overtaken extends Error {}

const passing = (text) => Object.assign(new Trouble(text), { passes: true })
export const offline = (name) => passing(`${name} cannot be reached. Your changes are safe on this device. Sync again when you are online.`)
export const busy = (name) => passing(`${name} is busy. Your changes are safe on this device. Try again in a minute.`)

/** What `open` gives for the first of these files that is ours. Others are the user's own, and are left alone. */
export async function firstOurs(files, open) {
  for (const file of files) {
    const ours = await open(file).catch((error) => {
      if (error instanceof Trouble && !error.passes) return null
      throw error
    })
    if (ours) return ours
  }
  return null
}

/** For making the file: when another device was first, that is fine. */
export const unlessMade = (error) => {
  if (!(error instanceof Overtaken)) throw error
}
/** What to tell the user: what went wrong, or `usual` when that says nothing to them. */
export const messageOf = (error, usual) => (error instanceof Trouble ? error.message : usual)
