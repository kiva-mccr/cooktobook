// Purpose: signing in on a service's own page, for services where the page is left
// and comes back. This part is the same for each of them.
//
// Rules and pitfalls:
// - What is noted before leaving works once. An answer that we did not ask for is
//   ignored, because someone may have made that link.
// - The address to come back to must be on the list at the service, letter for
//   letter.
import { recall, remember } from './remember.js'
import { Trouble } from './trouble.js'

const nameOf = (id) => `${id} asking`
export const home = () => location.origin + import.meta.env.BASE_URL

/** Notes { state, verifier, then } for when the page opens again. */
export function leaving({ id, company }, asked) {
  if (!remember(nameOf(id), asked)) throw new Trouble(`Your browser keeps nothing for this site, so it cannot sign in to ${company}. Allow it to store data and try again.`)
}

/** What a service put in the address, or null. Takes it out of there. */
export function answerInAddress() {
  const query = new URLSearchParams(location.search)
  if (!query.has('state') || !(query.has('code') || query.has('error'))) return null
  history.replaceState(null, '', location.pathname + location.hash)
  return query
}

/** What was noted, if this is the answer to it, or null. `refused`: the user said no. */
export function askedFor({ id, company }, query) {
  const asked = recall(nameOf(id))
  if (asked?.state !== query.get('state')) return null
  remember(nameOf(id), null)
  if (query.get('error') === 'access_denied') return { ...asked, refused: true }
  if (query.has('error')) throw new Trouble(`${company} did not sign you in (${query.get('error')}). Try again.`)
  return asked
}
