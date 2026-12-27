// Notes: share.jsx.md
import { useEffect, useState } from 'preact/hooks'
import { exampleBook } from '../book/sample.js'
import { slug } from '../engine/recipe.js'
import { linkTo } from './place.js'
import { titleOf } from './books.js'
import { CopyToApp } from './paste.jsx'
import { Recipe } from './recipe.jsx'
import { fromPlain, pack, toPlain, unpack } from './share.js'
import { LinkField, Rights, StoriesTick, useCopy } from './share-parts.jsx'

export function Share({ book }) {
  const [stories, setStories] = useState(false)
  const [link, setLink] = useState('')
  const { copy, said, setSaid } = useCopy(link)
  useEffect(() => {
    let current = true
    setLink('')
    setSaid('')
    pack(book, { stories }).then(
      (packed) => current && setLink(location.href.split('#')[0] + linkTo('shared', packed)),
      () =>
        current && setSaid('This recipe cannot be put in a link. The browser may be too old, or one of its lines is not supported yet.'),
    )
    return () => (current = false)
  }, [book, stories])
  return (
    <>
      <h1>Share {book.recipes[0].title}</h1>
      <Rights />
      <LinkField label="Link to this recipe" link={link}>
        Whoever has it can read the recipe and add it to their own. The recipe is inside the link, so nothing is stored online, and a link
        you have sent cannot be taken back.
      </LinkField>
      {book.notes.some((n) => n.kind === 'story') && <StoriesTick checked={stories} onChange={() => setStories(!stories)} />}
      <div class="row">
        <button class="btn go" disabled={!link} onClick={copy}>
          Copy the link
        </button>
        <span role="status">{said}</span>
      </div>
    </>
  )
}

/** What a first visitor can look at before typing anything. `onAdd` is as in Shared. */
export function Example({ onAdd }) {
  const [book] = useState(exampleBook)
  return (
    <Recipe book={book}>
      <p class="soft">An example. It is not saved until you add it.</p>
      <div class="row">
        <button class="btn go" onClick={() => onAdd((taken) => fromPlain(toPlain(book, { stories: true }), taken))}>
          Add to my recipes
        </button>
      </div>
    </Recipe>
  )
}

/** A recipe from a friend's link. `onAdd` saves it as a recipe of one's own. */
export function Shared({ packed, records, onAdd }) {
  const [state, setState] = useState({})
  useEffect(() => {
    let current = true
    unpack(packed).then(
      (book) => current && setState({ book }),
      (error) => current && setState({ wrong: error.message }),
    )
    return () => (current = false)
  }, [packed])
  const { book, wrong } = state
  if (wrong)
    return (
      <>
        <h1>Shared recipe</h1>
        <p class="wrong">{wrong}</p>
      </>
    )
  if (!book) return null
  const { title } = book.recipes[0]
  const known = records.some((r) => slug(titleOf(r)) === slug(title))
  return (
    <Recipe book={book}>
      <p class="soft">
        Shared with you.{' '}
        {known ? `You already have a recipe called “${title}”. Adding this one keeps both.` : 'It is not saved until you add it.'}
      </p>
      <div class="row">
        <button class="btn go" onClick={() => onAdd((taken) => unpack(packed, taken))}>
          Add to my recipes
        </button>
      </div>
      <CopyToApp hash={linkTo('shared', packed)} />
    </Recipe>
  )
}
