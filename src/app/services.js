// Notes: services.js.md
import { answerInAddress } from './away.js'
import { dropbox } from './dropbox.js'
import { google } from './google.js'
import { onedrive } from './onedrive.js'

const known = [dropbox, google, onedrive]
export const services = known.filter(({ ready }) => ready)
export const serviceOf = (id) => services.find((service) => service.id === id)
/** Also for a service that this site does not have. */
export const nameOf = (id) => known.find((service) => service.id === id)?.name ?? 'another service'

/** What a sign-in that left the page came back with: { service, pass, then }, or null. */
export async function backFrom() {
  // Before anything is awaited, so that the address is clean before anything can be tapped.
  const query = answerInAddress()
  if (!query) return null
  const answers = await Promise.all(services.map(async (service) => ({ service, answer: await service.back?.(query) })))
  const found = answers.find(({ answer }) => answer)
  return found ? { service: found.service, ...found.answer } : null
}
