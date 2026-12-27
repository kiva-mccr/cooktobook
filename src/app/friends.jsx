// Notes: friends.jsx.md
import { useEffect, useState } from 'preact/hooks'
import { Chapters } from './chapters.jsx'
import { linkTo } from './place.js'
import { lastSeen, look, tokenOf } from './friends.js'
import { CopyToApp, PasteLink } from './paste.jsx'
import { Recipe } from './recipe.jsx'
import { counted } from './select.jsx'
import { LinkField, Rights, StoriesTick, useCopy } from './share-parts.jsx'

export const People = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.9"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.9a3.5 3.5 0 0 1 0 6.2M18 14.6c2.1.8 3.5 2.7 3.5 5.4" />
  </svg>
)

const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const lastOf = ({ recipes }) => recipes[0]?.changed ?? 0

/** The books behind these addresses: { [token]: { book, wrong } }, each as soon as it is there. */
function useBooks(tokens) {
  const [books, setBooks] = useState({})
  useEffect(() => {
    let current = true
    const put = (token, change) => current && setBooks((all) => ({ ...all, [token]: { ...all[token], ...change } }))
    for (const token of tokens) {
      let fresh = false
      lastSeen(token).then((book) => book && !fresh && put(token, { book }))
      look(token).then(
        (book) => ((fresh = true), put(token, { book, wrong: null, now: true })),
        ({ message }) => put(token, { wrong: message }),
      )
    }
    return () => (current = false)
  }, [tokens.join()])
  return books
}

/** `mine` are one's own books, as { id, name, shared }. */
export function Friends({ friends, mine, onShare }) {
  const books = useBooks(friends)
  const sorted = [...friends].sort((a, b) => (books[b]?.book ? lastOf(books[b].book) : -1) - (books[a]?.book ? lastOf(books[a].book) : -1))
  return (
    <>
      <h1>What friends are making</h1>
      <PasteLink />
      {friends.length > 0 && (
        <ul class="feed">
          {sorted.map((token) => {
            const { book, wrong } = books[token] ?? {}
            return (
              <li key={token}>
                <p class="soft">
                  {book
                    ? [book.by, lastOf(book) && day.format(lastOf(book))].filter(Boolean).join(' · ')
                    : wrong
                      ? 'A friend’s book'
                      : 'Opening…'}
                </p>
                <h2>
                  <a href={linkTo('friends', token)}>{book?.name ?? (wrong ? 'Not here now' : ' ')}</a>
                </h2>
                {book && (
                  <p>
                    {counted(book.recipes.length)}
                    {book.recipes.length > 0 &&
                      `. Last worked on: ${book.recipes
                        .slice(0, 3)
                        .map((r) => r.title)
                        .join(', ')}`}
                    .
                  </p>
                )}
                {wrong && <p class="soft">{wrong}</p>}
              </li>
            )
          })}
        </ul>
      )}
      {mine.length > 0 && (
        <section class="yours">
          <h2>Your books</h2>
          <ul>
            {mine.map(({ id, name, shared }) => (
              <li key={id} class="row split">
                <span>
                  {name} <small>{shared ? 'Friends with the link can see it' : 'Private'}</small>
                </span>
                <button class="btn" aria-label={shared ? `Change the link to ${name}` : `Share ${name}`} onClick={() => onShare(id)}>
                  {shared ? 'Change' : 'Share'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

/**
 * A friend's book, or with `recipe` one recipe in it. `known`: it is among the
 * friends. `own`: it is the user's own book. `onArrive` is called with the book when it was
 * opened from the link that was sent.
 */
export function FriendBook({ token, recipe, known, own, onArrive, onAdd, onRemove }) {
  const { book, wrong, now } = useBooks([token])[token] ?? {}
  const [sent] = useState(Boolean(onArrive)) // Stays true when the address changes after arriving.
  useEffect(() => {
    if (now && onArrive) onArrive(book)
  }, [now])
  if (!book)
    return wrong ? (
      <>
        <h1>A friend’s book</h1>
        <p class="wrong">{wrong}</p>
        {known && (
          <div class="keep">
            <button class="btn plain" onClick={() => onRemove()}>
              Remove from my friends
            </button>
          </div>
        )}
      </>
    ) : (
      <p class="soft" role="status">
        Opening the book…
      </p>
    )
  if (recipe) {
    const one = book.recipes.find((r) => r.id === recipe)
    if (!one)
      return (
        <>
          <h1>{book.name}</h1>
          <p>This recipe is no longer in the book.</p>
        </>
      )
    return (
      <Recipe key={one.id} book={one.book}>
        <p class="soft">
          From “{book.name}”{book.by && ` by ${book.by}`}.
        </p>
        <div class="row">
          <button class="btn go" onClick={() => onAdd(one.plain)}>
            Add to my recipes
          </button>
        </div>
      </Recipe>
    )
  }
  return (
    <>
      <div class="title">
        {book.by && <p class="soft">{book.by}</p>}
        <h1>{book.name}</h1>
        <p class="soft">
          {counted(book.recipes.length)}
          {lastOf(book) > 0 && `, last changed ${day.format(lastOf(book))}`}.
          {book.unread > 0 && ` ${counted(book.unread)} could not be read.`}
        </p>
        {own && <p>This is your own book, the way your friends see it.</p>}
        {wrong && <p class="wrong">{wrong} This is how it was last time.</p>}
      </div>
      {sent && <CopyToApp hash={linkTo('friend', token)} />}
      <div class="contents">
        <Chapters
          recipes={book.recipes}
          row={(r) => (
            <li key={r.id}>
              <a href={linkTo('friends', token, [r.id])}>
                <span>{r.title}</span>
              </a>
            </li>
          )}
        />
        {!book.recipes.length && <p>Nothing in this book yet.</p>}
      </div>
      {known && (
        <div class="keep">
          <button class="btn plain" onClick={() => onRemove(book.name)}>
            Remove from my friends
          </button>
        </div>
      )}
    </>
  )
}

/** Making, changing and turning off the link to a book. `usual` is the name given for another book. */
export function ShareBook({ book, share, stories: any, usual, drive, onChange }) {
  const [by, setBy] = useState(share?.by ?? usual)
  const [ticked, setTicked] = useState(false)
  const stories = share?.stories ?? ticked // Another device may change it.
  useEffect(() => share && setBy(share.by), [share?.by])
  const { on, service, signedIn, busy, moved, many } = drive
  const here = Boolean(share && on)
  const link = here && location.href.split('#')[0] + linkTo('friend', tokenOf(share.url))
  const { copy, said, setSaid } = useCopy(link)
  const change = (parts) => here && onChange(parts)
  const able = on && service.sharing
  const ready = signedIn && !moved && !many
  return (
    <>
      <h1>Share {book.name}</h1>
      <p class="narrow">
        Friends who open the link see this book, and what you add to it later. They can read the recipes and copy them, but not change
        yours.
      </p>
      {!able && (
        <>
          <p class="narrow">
            {on
              ? `This works with Dropbox, and not with ${service.name} yet.`
              : 'The copy that your friends see is kept in your own online storage, so connect that first.'}
          </p>
          {!on && (
            <div class="row">
              <a class="btn go" href="#places">
                Connect your online storage
              </a>
            </div>
          )}
        </>
      )}
      {able && (
        <>
          <Rights />
          <label class="field narrow">
            Your name, for your friends
            <input
              type="text"
              maxLength={60}
              placeholder="Nora’s kitchen"
              value={by}
              onInput={(e) => setBy(e.target.value)}
              onChange={() => change({ by: by.trim() })}
            />
            <small>Not needed.</small>
          </label>
          {any && <StoriesTick checked={stories} onChange={() => (setTicked(!stories), change({ stories: !stories }))} />}
          {here && (
            <LinkField label="Friends link" link={link}>
              Anyone who has it can look, so send it only to friends. The copy they see is in your own {service.name}. After you turn the
              link off, they keep only what they already opened.
            </LinkField>
          )}
          {ready ? (
            <div class="row">
              {here ? (
                <>
                  <button class="btn go" onClick={copy}>
                    Copy the link
                  </button>
                  <button class="btn" disabled={busy} onClick={() => (setSaid(''), drive.unshare(book.id))}>
                    {busy ? 'One moment…' : 'Turn the link off'}
                  </button>
                </>
              ) : (
                <button class="btn go" disabled={busy} onClick={() => drive.share(book.id, { by: by.trim(), stories })}>
                  {busy ? 'One moment…' : 'Make a friends link'}
                </button>
              )}
              <span role="status">{said}</span>
            </div>
          ) : (
            <div class="row">
              {signedIn ? (
                <a class="btn" href="#recipes">
                  First finish the question about your storage
                </a>
              ) : (
                <button class="btn go" disabled={busy} onClick={drive.sync}>
                  Sign in to {service.name}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </>
  )
}
