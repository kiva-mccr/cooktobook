// Purpose: a friend's link that was opened in the wrong place. On an iPhone, links
// open in the browser, which shares nothing with the app on the home screen. So the
// browser offers to copy the link, and the app has a field to paste it in.
//
// Rules and pitfalls:
// - A pasted link goes to its own address in the app, as if it was tapped. The
//   pages there check it, because it comes from outside.
// - Only the part from # on counts: the site may move, and old links live on.
// - "#friends/…" is what the address bar shows once a book was opened. It is taken
//   as "#friend/…", the link that was sent, because only that adds the book.
// - A field of one line drops line breaks, which would glue the next line of a
//   message to the link. So the link is taken out while pasting.
// - A page can't tell whether the app is on the home screen, so the tip asks.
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
        <input id="friend-link" type="text" autoComplete="off" autoCapitalize="off" spellcheck={false} value={text} onInput={(e) => type(e.target.value)} onPaste={paste} />
        <button class="btn go">Open</button>
      </div>
      {wrong ? <p class="wrong" role="alert">This is not a link to a recipe or a book. Copy the whole link from your friend’s message.</p> : <small>A link to a book or to one recipe.</small>}
    </form>
  )
}

// Only iPhones and iPads have `standalone` and a touch screen.
const inPhoneBrowser = () => navigator.standalone === false && navigator.maxTouchPoints > 1

/** `hash` is the address of the link that was sent, from # on. */
export function CopyToApp({ hash }) {
  const [said, setSaid] = useState('')
  if (!inPhoneBrowser()) return null
  const copy = () => navigator.clipboard.writeText(location.href.split('#')[0] + hash).then(() => setSaid('Copied.'), () => setSaid('The browser did not allow copying. Copy the link from your friend’s message.'))
  return (
    <div class="tip">
      <p><strong>Is CookToBook on your home screen?</strong> It can’t see what you open here. Copy this link, then paste it there under “What friends are making”.</p>
      <div class="row">
        <button class="btn" onClick={copy}>Copy the link</button>
        <span role="status">{said}</span>
      </div>
    </div>
  )
}
