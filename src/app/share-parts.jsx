// Notes: share-parts.jsx.md
import { useState } from 'preact/hooks'

/** Copying `link`: { copy, said, setSaid }, where `said` is how it went. */
export function useCopy(link) {
  const [said, setSaid] = useState('')
  const copy = () =>
    navigator.clipboard.writeText(link).then(
      () => setSaid('Copied. Paste it in a message.'),
      () => setSaid('The browser did not allow copying. Select the link and copy it.'),
    )
  return { copy, said, setSaid }
}

export const Rights = () => (
  <p class="soft narrow">
    <strong>Before you share:</strong> share only recipes that are yours to share. A list of ingredients is fine; wording copied from a book
    or website needs the owner’s permission.
  </p>
)

/** The link to select, with a word about it. */
export const LinkField = ({ label, link, children }) => (
  <div class="field narrow">
    <label for="link">{label}</label>
    <input id="link" type="text" readOnly value={link} onFocus={(e) => e.target.select()} />
    <small>{children}</small>
  </div>
)

export const StoriesTick = ({ checked, onChange }) => (
  <label class="tick">
    <input type="checkbox" checked={checked} onChange={onChange} /> Include notes marked as stories
  </label>
)
