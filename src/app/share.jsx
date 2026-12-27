// Purpose: sharing one recipe by link: the page that makes the link, and the one
// a friend sees.
//
// Rules and pitfalls:
// - Nothing is saved on the friend's device before "Add to my recipes".
// - Stories may be private, so they stay out of the link until they are ticked.
import { useEffect, useState } from 'preact/hooks'
import { slug } from '../engine/recipe.js'
import { linkTo } from './place.js'
import { titleOf } from './books.js'
import { CopyToApp } from './paste.jsx'
import { Recipe } from './recipe.jsx'
import { pack, unpack } from './share.js'

export function Share({ book }) {
  const [stories, setStories] = useState(false)
  const [link, setLink] = useState('')
  const [said, setSaid] = useState('')
  useEffect(() => {
    let current = true
    setLink('')
    setSaid('')
    pack(book, { stories }).then(
      (packed) => current && setLink(location.href.split('#')[0] + linkTo('shared', packed)),
      () => current && setSaid('This recipe cannot be put in a link. The browser may be too old, or one of its lines is not supported yet.'),
    )
    return () => (current = false)
  }, [book, stories])
  const copy = () => navigator.clipboard.writeText(link).then(() => setSaid('Copied. Paste it in a message.'), () => setSaid('The browser did not allow copying. Select the link and copy it.'))
  return (
    <>
      <h1>Share {book.recipes[0].title}</h1>
      <p class="soft narrow"><strong>Before you share:</strong> share only recipes that are yours to share. A list of ingredients is fine; wording copied from a book or website needs the owner’s permission.</p>
      <div class="field narrow">
        <label for="link">Link to this recipe</label>
        <input id="link" type="text" readOnly value={link} onFocus={(e) => e.target.select()} />
        <small>Whoever has it can read the recipe and add it to their own. The recipe is inside the link, so nothing is stored online, and a link you have sent cannot be taken back.</small>
      </div>
      {book.notes.some((n) => n.kind === 'story') && <label class="tick"><input type="checkbox" checked={stories} onChange={() => setStories(!stories)} /> Include notes marked as stories</label>}
      <div class="row">
        <button class="btn go" disabled={!link} onClick={copy}>Copy the link</button>
        <span role="status">{said}</span>
      </div>
    </>
  )
}

/** A recipe from a friend's link. `onAdd` saves it as a recipe of one's own. */
export function Shared({ packed, records, onAdd }) {
  const [state, setState] = useState({})
  useEffect(() => {
    let current = true
    unpack(packed).then((book) => current && setState({ book }), (error) => current && setState({ wrong: error.message }))
    return () => (current = false)
  }, [packed])
  const { book, wrong } = state
  if (wrong) return <><h1>Shared recipe</h1><p class="wrong">{wrong}</p></>
  if (!book) return null
  const { title } = book.recipes[0]
  const known = records.some((r) => slug(titleOf(r)) === slug(title))
  return (
    <Recipe book={book}>
      <p class="soft">Shared with you. {known ? `You already have a recipe called “${title}”. Adding this one keeps both.` : 'It is not saved until you add it.'}</p>
      <div class="row"><button class="btn go" onClick={() => onAdd((taken) => unpack(packed, taken))}>Add to my recipes</button></div>
      <CopyToApp hash={linkTo('shared', packed)} />
    </Recipe>
  )
}
