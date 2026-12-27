// Notes: paste.jsx.md
import { useState } from 'preact/hooks'
import { linkTo } from './place.js'

/** The first friend's link in a text: { text, hash }, or null. */
export function linkIn(text) {
  const [all, screen, id] = /(?:https?:\S*)?#(friend|shared)s?\/([\w.-]+)/.exec(text) ?? []
  return all ? { text: all, hash: linkTo(screen, id) } : null
}

export function PasteLink() {
  const [text, setText] = useState('')
  const [wrong, setWrong] = useState(false)
  const type = (value) => (setText(value), setWrong(false))
  const paste = (e) => {
    const link = linkIn(e.clipboardData?.getData('text') ?? '')
    if (link) (e.preventDefault(), type(link.text))
  }
  const submit = (e) => {
    e.preventDefault()
    const link = linkIn(text)
    if (link) return (location.hash = link.hash)
    setWrong(true)
    e.target.querySelector('input').focus()
  }
  return (
    <form class="field narrow" onSubmit={submit}>
      <label for="friend-link">Paste a friend’s link</label>
      <div class="find">
        <input
          id="friend-link"
          type="text"
          autoComplete="off"
          autoCapitalize="off"
          spellcheck={false}
          value={text}
          onInput={(e) => type(e.target.value)}
          onPaste={paste}
        />
        <button class="btn go">Open</button>
      </div>
      {wrong ? (
        <p class="wrong" role="alert">
          This is not a link to a recipe or a book. Copy the whole link from your friend’s message.
        </p>
      ) : (
        <small>A link to a book or to one recipe.</small>
      )}
    </form>
  )
}

// Only iPhones and iPads have `standalone` and a touch screen.
const inPhoneBrowser = () => navigator.standalone === false && navigator.maxTouchPoints > 1

/** `hash` is the address of the link that was sent, from # on. */
export function CopyToApp({ hash }) {
  const [said, setSaid] = useState('')
  if (!inPhoneBrowser()) return null
  const copy = () =>
    navigator.clipboard.writeText(location.href.split('#')[0] + hash).then(
      () => setSaid('Copied.'),
      () => setSaid('The browser did not allow copying. Copy the link from your friend’s message.'),
    )
  return (
    <div class="copy-tip">
      <p>
        <strong>Is Crumbmark on your home screen?</strong> It can’t see what you open here. Copy this link, then paste it there under “What
        friends are making”.
      </p>
      <div class="row">
        <button class="btn" onClick={copy}>
          Copy the link
        </button>
        <span role="status">{said}</span>
      </div>
    </div>
  )
}
