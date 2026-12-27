// Notes: recipes.jsx.md
import { useEffect, useRef, useState } from 'preact/hooks'
import { linkTo } from './place.js'
import { all, idOf, isIn, titleOf } from './books.js'
import { BinderLine } from './changes.jsx'
import { byName, Chapters } from './chapters.jsx'
import { Choice } from './choice.jsx'
import { LookButton } from './look.jsx'
import { counted, SelectBar } from './select.jsx'
import { Moved, stateOf } from './sync.jsx'
import firstPage from './first-page.webp'

/** The name of the open book. Tapping it lists the others, and what can be done with this one. */
function Switcher({ shelf, here, everything, sharing, alone, onOpen, onDeleteBook }) {
  const [open, setOpen] = useState(false)
  const box = useRef()
  const button = useRef()
  useEffect(() => {
    if (!open) return
    const outside = (e) => box.current.contains(e.target) || setOpen(false)
    const escape = (e) => e.key === 'Escape' && (setOpen(false), button.current.focus())
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => (document.removeEventListener('pointerdown', outside), document.removeEventListener('keydown', escape))
  }, [open])
  const left = (e) => e.relatedTarget && !box.current.contains(e.relatedTarget) && setOpen(false)
  const count = (id) => counted(everything.filter((r) => isIn(r, id)).length)
  return (
    <div class="switch" ref={box} onFocusOut={left}>
      <h1>
        <button class="name" ref={button} aria-expanded={open} onClick={() => setOpen(!open)}>
          {here.name}
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
            <path d="m4 7 6 6 6-6" />
          </svg>
        </button>
      </h1>
      {open && (
        <ul class="menu">
          {shelf.map(({ id, name }) => (
            <li key={id}>
              <button
                aria-current={id === here.id ? 'true' : undefined}
                onClick={() => (onOpen(id), setOpen(false), button.current.focus())}
              >
                {name} <small>{count(id)}</small>
              </button>
            </li>
          ))}
          <li>
            <a href="#new">Start another book</a>
          </li>
          {here.id !== all.id && (
            <>
              {sharing && everything.length > 0 && (
                <li class="apart">
                  <a href="#share-book">Share this book</a>
                </li>
              )}
              {everything.length > 0 && (
                <li class={sharing ? '' : 'apart'}>
                  <a href="#choose">Choose recipes for this book</a>
                </li>
              )}
              <li class={everything.length ? '' : 'apart'}>
                <a href="#rename">Rename this book</a>
              </li>
              <li>
                <button onClick={() => (setOpen(false), onDeleteBook())}>Delete this book</button>
              </li>
            </>
          )}
          {alone && (
            <li class="apart">
              <a href="#friends">What friends are making</a>
            </li>
          )}
        </ul>
      )}
    </div>
  )
}

/** Naming a book: a new one, or the open one if `was` is its name now. */
export function NameBook({ was = '', onName }) {
  const [name, setName] = useState(was)
  const field = useRef()
  const submit = (e) => (e.preventDefault(), name.trim() ? onName(name.trim()) : field.current.focus())
  return (
    <>
      <h1>{was ? 'Rename this book' : 'Start another book'}</h1>
      <form class="form" onSubmit={submit}>
        <label class="field">
          Name
          <input type="text" ref={field} placeholder="Cocktails" value={name} onInput={(e) => setName(e.target.value)} />
          <small>This is also the title it prints with.{!was && ' You can change it later.'}</small>
        </label>
        <div class="row">
          <button class="btn go">{was ? 'Save' : 'Start this book'}</button>
          <a class="btn plain" href="#recipes">
            Cancel
          </a>
        </div>
      </form>
    </>
  )
}

/** Ticking which recipes are in the open book. */
export function ChooseRecipes({ here, everything, onSave }) {
  // Only what is ticked or unticked here is saved: another tab may add more.
  const [flipped, setFlipped] = useState([])
  const on = everything.filter((r) => isIn(r, here.id) !== flipped.includes(r.key)).map((r) => r.key)
  const flip = (next) => {
    const key = [...on, ...next].find((k) => on.includes(k) !== next.includes(k))
    setFlipped(flipped.includes(key) ? flipped.filter((k) => k !== key) : [...flipped, key])
  }
  const options = Object.fromEntries([...everything].sort((a, b) => byName(titleOf(a), titleOf(b))).map((r) => [r.key, titleOf(r)]))
  return (
    <>
      <h1>Recipes in {here.name}</h1>
      <div class="form">
        <Choice many label="Recipes" options={options} value={on} onChange={flip} />
        <div class="bar row">
          <button class="btn go" onClick={() => onSave(flipped.map((key) => [key, on.includes(key)]))}>
            Save
          </button>
          <a class="btn plain" href="#recipes">
            Cancel
          </a>
        </div>
      </div>
    </>
  )
}

// `records` are the recipes of the book that is open (`here`), `sheets` those that its binder is about, and `everything`
// those of all books. With one book only, nothing is said about other books.
// `drive` is the online storage (see sync.jsx), if the site has any.
// `alone`: there are no friends yet, so the way to them is in the menu.
export function Recipes({
  drive,
  alone,
  shelf,
  here,
  everything,
  onOpen,
  onDeleteBook,
  records,
  sheets,
  binder,
  onFiled,
  onForget,
  onSaveCopy,
  onOpenCopy,
  onTakeOut,
  onDelete,
}) {
  const [wanted, setWanted] = useState('')
  // The keys of the selected recipes, or null when not selecting.
  const [on, setOn] = useState(null)
  const selecting = on !== null && records.length > 0
  const find = useRef()
  // The button that was tapped is replaced, so the keyboard would lose its place.
  const select = (keys) => (setOn(keys), setTimeout(() => find.current?.querySelector('button')?.focus()))
  const many = shelf.length > 1
  const isBook = many && here.id !== all.id
  const open = (
    <label class="btn plain">
      {drive?.on ? 'Restore a backup' : 'Open a backup'}
      <input
        type="file"
        accept=".json,application/json"
        onChange={(e) => (e.target.files[0] && onOpenCopy(e.target.files[0]), (e.target.value = ''))}
      />
    </label>
  )
  if (!everything.length && !many) {
    return (
      <div class="hello">
        <div class="say">
          <h1>
            Type a recipe.
            <br />
            Print a book.
          </h1>
          <p class="narrow">
            Type your recipes the way you always write them. Cups and spoons get their weight in grams, ready for a book you can print.
          </p>
          <div class="row">
            <a class="btn go" href="#add">
              Add your first recipe
            </a>
            <a class="btn" href="#example">
              See an example
            </a>
          </div>
          <div class="row">
            {open}
            {drive && !drive.on && (
              <a class="btn plain" href="#places">
                Connect your online storage
              </a>
            )}
            <LookButton />
          </div>
          <p class="soft">Free, no account. Your recipes stay on this device.</p>
        </div>
        <img src={firstPage} width="640" height="828" alt="A printed page: banana bread, with grams beside the cups" />
      </div>
    )
  }
  const text = wanted.trim().toLowerCase()
  const has = (r) => [titleOf(r), ...r.book.ingredients.map((i) => i.original)].some((t) => t.toLowerCase().includes(text))
  const found = records.filter(has)
  const waiting = (r) => r.book.ingredients.filter((i) => i.status === 'flagged').length
  const inSight = found.map((r) => r.key)
  // Another tab may have removed some meanwhile.
  const picked = selecting ? records.filter((r) => on.includes(r.key)) : []
  const everyOne = inSight.length > 0 && inSight.every((key) => on?.includes(key))
  const flip = (key) => setOn(on.includes(key) ? on.filter((k) => k !== key) : [...on, key])
  const flipAll = () => setOn(everyOne ? on.filter((k) => !inSight.includes(k)) : [...new Set([...on, ...inSight])])
  const others = (r) => (isBook ? shelf.filter((b) => b.id !== all.id && b.id !== here.id && isIn(r, b.id)).map((b) => b.name) : [])
  const row = (r) => {
    if (!selecting) {
      return (
        <a href={linkTo('recipe', idOf(r))}>
          <span>{titleOf(r)}</span>
          {waiting(r) > 0 && <span class="flag">{waiting(r)} to check</span>}
        </a>
      )
    }
    const also = others(r)
    return (
      <label class="pick">
        <input type="checkbox" checked={on.includes(r.key)} onChange={() => flip(r.key)} />
        <span>{titleOf(r)}</span>
        {also.length > 0 && <small>also in {also.join(', ')}</small>}
      </label>
    )
  }
  const removeWith = (work) => async () => (await work(picked.map((r) => r.key))) && setOn(null)
  return (
    <>
      <div class="row split">
        <Switcher
          shelf={shelf}
          here={here}
          everything={everything}
          sharing={Boolean(drive)}
          alone={alone}
          onOpen={(id) => (setWanted(''), setOn(null), onOpen(id))}
          onDeleteBook={() => (setWanted(''), setOn(null), onDeleteBook())}
        />
        {!selecting && (
          <a class="btn go" href="#add">
            Add a recipe
          </a>
        )}
      </div>
      {drive?.on && drive.moved && <Moved drive={drive} />}
      {!selecting && <BinderLine binder={binder} records={sheets} onFiled={onFiled} onForget={onForget} />}
      {records.length > 0 && (
        <div class={`find ${selecting ? 'selecting' : ''}`} ref={find}>
          <input
            type="search"
            placeholder="Search by title or ingredient"
            aria-label="Search recipes"
            value={wanted}
            onInput={(e) => setWanted(e.target.value)}
          />
          {selecting ? (
            <>
              <button class="btn" key="all" disabled={!found.length} onClick={flipAll}>
                {everyOne ? 'Select none' : 'Select all'}
              </button>
              <button class="btn" key="done" onClick={() => select(null)}>
                Done
              </button>
            </>
          ) : (
            <button class="btn" key="select" onClick={() => select([])}>
              Select
            </button>
          )}
        </div>
      )}
      <div class="contents">
        <Chapters recipes={found} row={(r) => <li key={r.key}>{row(r)}</li>} />
        {!records.length && (
          <p class="narrow">
            Nothing in this book yet.
            {everything.length > 0 && (
              <>
                {' '}
                Add a new recipe, or <a href="#choose">choose some you already have</a>.
              </>
            )}
          </p>
        )}
        {records.length > 0 && !found.length && <p>No recipe has “{wanted}” in it.</p>}
      </div>
      {selecting ? (
        <SelectBar
          picked={picked}
          hidden={picked.filter((r) => !inSight.includes(r.key)).length}
          others={others}
          many={many}
          from={isBook && here.name}
          onTakeOut={removeWith(onTakeOut)}
          onDelete={removeWith(onDelete)}
        />
      ) : (
        <div class="keep row split">
          <p>
            {many ? 'All your books are' : 'Your recipes are'} kept on this device{' '}
            {drive?.on ? `and in your ${drive.service.name}. ${stateOf(drive)}` : 'only.'}
          </p>
          <div class="row">
            {drive && (
              <a class="btn" href="#places">
                {drive.on ? 'Change' : 'Keep them in more places'}
              </a>
            )}
            <button class="btn" onClick={onSaveCopy}>
              Save a backup
            </button>
            {open}
            <LookButton />
          </div>
        </div>
      )}
    </>
  )
}
