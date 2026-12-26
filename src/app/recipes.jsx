// Purpose: the list of recipes, laid out like the book's contents page.
import { useEffect, useRef, useState } from 'preact/hooks'
import { linkTo } from './app.jsx'
import { all, isIn } from './books.js'
import { BinderLine } from './changes.jsx'
import { Choice } from './choice.jsx'
import { counted, SelectBar } from './select.jsx'
import { wholeBook } from './store.js'
import { lastSync, SheetLink } from './sync.jsx'

const byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true })

/** The name of the open book. Tapping it lists the others. */
function Switcher({ shelf, here, everything, onOpen }) {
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
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="m4 7 6 6 6-6" /></svg>
        </button>
      </h1>
      {open && (
        <ul class="menu">
          {shelf.map(({ id, name }) => (
            <li key={id}>
              <button aria-current={id === here.id ? 'true' : undefined} onClick={() => (onOpen(id), setOpen(false), button.current.focus())}>
                {name} <small>{count(id)}</small>
              </button>
            </li>
          ))}
          <li><a href="#new">Start another book</a></li>
        </ul>
      )}
    </div>
  )
}

/** Naming a new book. */
export function NewBook({ onStart }) {
  const [name, setName] = useState('')
  const field = useRef()
  const submit = (e) => (e.preventDefault(), name.trim() ? onStart(name.trim()) : field.current.focus())
  return (
    <>
      <h1>Start another book</h1>
      <form class="form" onSubmit={submit}>
        <label class="field">
          Name
          <input type="text" ref={field} placeholder="Cocktails" value={name} onInput={(e) => setName(e.target.value)} />
          <small>This is also the title it prints with. You can change it later.</small>
        </label>
        <div class="row">
          <button class="btn go">Start this book</button>
          <a class="btn plain" href="#recipes">Cancel</a>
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
  const title = (r) => r.book.recipes[0].title
  const options = Object.fromEntries([...everything].sort((a, b) => byName(title(a), title(b))).map((r) => [r.key, title(r)]))
  return (
    <>
      <h1>Recipes in {here.name}</h1>
      <div class="form">
        <Choice many label="Recipes" options={options} value={on} onChange={flip} />
        <div class="bar row">
          <button class="btn go" onClick={() => onSave(flipped.map((key) => [key, on.includes(key)]))}>Save</button>
          <a class="btn plain" href="#recipes">Cancel</a>
        </div>
      </div>
    </>
  )
}

// `records` are the recipes of the book that is open (`here`), and `everything`
// those of all books. With one book only, nothing about books is shown.
// `drive` is Google Drive (see sync.jsx), if the site has it.
export function Recipes({ drive, shelf, here, everything, onOpen, onDeleteBook, records, binder, onFiled, onForget, onSaveCopy, onOpenCopy, onTakeOut, onDelete }) {
  const [wanted, setWanted] = useState('')
  // The keys of the selected recipes, or null when not selecting.
  const [on, setOn] = useState(null)
  const selecting = on !== null && records.length > 0
  const find = useRef()
  // The button that was tapped is replaced, so the keyboard would lose its place.
  const select = (keys) => (setOn(keys), setTimeout(() => find.current?.querySelector('button')?.focus()))
  const book = wholeBook(records)
  const many = shelf.length > 1
  const isBook = many && here.id !== all.id
  const open = (
    <label class="btn plain">
      Open a copy
      <input type="file" accept=".json,application/json" onChange={(e) => (e.target.files[0] && onOpenCopy(e.target.files[0]), (e.target.value = ''))} />
    </label>
  )
  if (!everything.length && !many) {
    return (
      <>
        <h1>Type a recipe.<br />Print a book.</h1>
        <p class="narrow">Type your recipes the way you always write them. Cups and spoons get their weight in grams, ready for a book you can print.</p>
        <div class="row">
          <a class="btn go" href="#add">Add your first recipe</a>
          {open}
          {drive && !drive.on && <a class="btn plain" href="#connect">Connect Google Drive</a>}
        </div>
        <p class="soft">Free, no account. Your recipes stay on this device.</p>
      </>
    )
  }
  const text = wanted.trim().toLowerCase()
  const has = (r) => [r.title, ...book.ingredients.filter((i) => i.recipeId === r.id).map((i) => i.original)].some((t) => t.toLowerCase().includes(text))
  const found = book.recipes.filter(has).sort((a, b) => byName(a.title, b.title))
  const chapters = [...new Set(found.map((r) => r.category.trim()))].sort((a, b) => !a - !b || byName(a, b))
  const waiting = (r) => book.ingredients.filter((i) => i.recipeId === r.id && i.status === 'flagged').length
  const recordOf = new Map(records.map((r) => [r.book.recipes[0], r]))
  const inSight = found.map((r) => recordOf.get(r).key)
  // Another tab may have removed some meanwhile.
  const picked = selecting ? records.filter((r) => on.includes(r.key)) : []
  const everyOne = inSight.length > 0 && inSight.every((key) => on?.includes(key))
  const flip = (key) => setOn(on.includes(key) ? on.filter((k) => k !== key) : [...on, key])
  const flipAll = () => setOn(everyOne ? on.filter((k) => !inSight.includes(k)) : [...new Set([...on, ...inSight])])
  const others = (r) => (isBook ? shelf.filter((b) => b.id !== all.id && b.id !== here.id && isIn(r, b.id)).map((b) => b.name) : [])
  const row = (r) => {
    if (!selecting) {
      return (
        <a href={linkTo('recipe', r.id)}>
          <span>{r.title}</span>
          {waiting(r) > 0 && <span class="flag">{waiting(r)} to check</span>}
        </a>
      )
    }
    const { key } = recordOf.get(r)
    const also = others(recordOf.get(r))
    return (
      <label class="pick">
        <input type="checkbox" checked={on.includes(key)} onChange={() => flip(key)} />
        <span>{r.title}</span>
        {also.length > 0 && <small>also in {also.join(', ')}</small>}
      </label>
    )
  }
  const removeWith = (work) => async () => (await work(picked.map((r) => r.key))) && setOn(null)
  return (
    <>
      <div class="row split">
        {many ? <Switcher shelf={shelf} here={here} everything={everything} onOpen={(id) => (setWanted(''), setOn(null), onOpen(id))} /> : <h1>Recipes</h1>}
        {!selecting && <a class="btn go" href="#add">Add a recipe</a>}
      </div>
      {!selecting && <BinderLine binder={binder} records={records} onFiled={onFiled} onForget={onForget} />}
      {records.length > 0 && (
        <div class={`find ${selecting ? 'selecting' : ''}`} ref={find}>
          <input type="search" placeholder="Search by title or ingredient" aria-label="Search recipes" value={wanted} onInput={(e) => setWanted(e.target.value)} />
          {selecting ? (
            <>
              <button class="btn" key="all" disabled={!found.length} onClick={flipAll}>{everyOne ? 'Select none' : 'Select all'}</button>
              <button class="btn" key="done" onClick={() => select(null)}>Done</button>
            </>
          ) : <button class="btn" key="select" onClick={() => select([])}>Select</button>}
        </div>
      )}
      <div class="contents">
        {chapters.map((name) => (
          <section class="chapter" key={name}>
            <h2>{name || 'Other recipes'}</h2>
            <ul>
              {found.filter((r) => r.category.trim() === name).map((r) => (
                <li key={r.id}>{row(r)}</li>
              ))}
            </ul>
          </section>
        ))}
        {!records.length && <p class="narrow">Nothing in this book yet.{everything.length > 0 && ' Add a new recipe, or choose some you already have.'}</p>}
        {records.length > 0 && !found.length && <p>No recipe has “{wanted}” in it.</p>}
      </div>
      {selecting ? (
        <SelectBar picked={picked} hidden={picked.filter((r) => !inSight.includes(r.key)).length} others={others} many={many} from={isBook && here.name} onTakeOut={removeWith(onTakeOut)} onDelete={removeWith(onDelete)} />
      ) : (
        <div class="keep row split">
          <p>{many ? 'All your books are' : 'Your recipes are'} kept on this device {drive?.on ? `and in your Google Drive (${drive.drive.account}). ${lastSync(drive)}` : 'only.'}</p>
          <div class="row">
            {drive && !drive.on && <a class="btn" href="#connect">Connect Google Drive</a>}
            {drive?.on && <SheetLink drive={drive} />}
            {drive?.on && <button class="btn plain" onClick={drive.disconnect}>Disconnect</button>}
            {!many && <a class="btn plain" href="#new">Start another book</a>}
            {isBook && <button class="btn plain" onClick={onDeleteBook}>Delete this book</button>}
            {isBook && everything.length > 0 && <a class="btn" href="#choose">Choose recipes</a>}
            <button class="btn" onClick={onSaveCopy}>Save a copy</button>
            {open}
          </div>
        </div>
      )}
    </>
  )
}
