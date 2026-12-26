// Purpose: one recipe to read, with its notes.
//
// Rules and pitfalls:
// - Lines show what the PDF prints, through the book's own batchLine().
// - The batch size is never saved: the recipe opens as written. It is chosen under
//   the recipe, so the heading above the ingredients names it too.
import { useState } from 'preact/hooks'
import { batchLine, batchName, batchNote, batchYield, withFractions } from '../book/pages.js'
import { parseLine } from '../engine/parse-line.js'
import { inOrder, isDrink, isWhole, newId, settleNotes } from '../engine/recipe.js'
import { linkTo } from './app.jsx'
import { remembered, styleOf } from './book.jsx'
import { Choice } from './choice.jsx'
import { fileName, FirstTime, MakeButton, useMaker } from './maker.jsx'
import { keepUnits, myUnits, UnitChoice } from './units.jsx'

// The x keeps them in this order: an object puts plain numbers first.
const sizes = { 'x0.5': '½×', x1: 'As written', 'x1.5': '1½×', x2: '2×', x3: '3×', other: 'Other' }
function readSize(text) {
  if (!/^[\d\s.,/½⅓⅔¼¾]+$/.test(text)) return null
  const n = parseLine(`${text.trim().replace(',', '.')} x`).quantity
  return n >= 0.1 && n <= 20 ? n : null
}
const kinds = { story: 'Story', tip: 'Tip', warning: 'Warning' }

// Give it a `key` that holds everything the page depends on, so that an outdated
// PDF is never offered. `children` are the other buttons of the recipe.
function Print({ book, batch, disabled, look, binder, styles, units, children }) {
  const maker = useMaker()
  const name = batch === 1 ? '' : batchName(batch).toLowerCase()
  const make = () => {
    const { style, paper, notes } = remembered(look, binder)
    return maker.make(book, { style: styleOf(style, styles), paper, notes, units, binding: 'binder', batch })
  }
  return (
    <div class="field">
      <div class="row">
        <div class="field" role="status">
          {maker.state.step === 'ready' ? (
            <>
              <p><strong>Your page is ready to print.</strong></p>
              <a class="btn go" href={maker.state.url} download={fileName(`${book.recipes[0].title} ${name}`)}>Download PDF</a>
            </>
          ) : (
            <MakeButton maker={maker} label={name ? `Print: ${name}` : 'Print this recipe'} disabled={disabled} onClick={make} />
          )}
        </div>
        {children}
      </div>
      <FirstTime maker={maker} />
    </div>
  )
}

// `look` is the id of the book whose style to print in, and `binder` its binder. `books` are all books by
// id, and `inBooks` the ids of those this recipe is in. With `children` it can only be read, and they take the
// place of its buttons.
export function Recipe({ book, look, binder, styles, books, inBooks, onBooks, start, onType, onNotes, children }) {
  const { recipes: [recipe], notes } = book
  const [size, setSize] = useState('x1')
  const [typedSize, setTypedSize] = useState('')
  const own = readSize(typedSize)
  const batch = size === 'other' ? own ?? 1 : Number(size.slice(1))
  const [units, setUnits] = useState(myUnits)
  const [adding, setAdding] = useState(false)
  // The note being written. It outlives a reload, but not the line it is on.
  const [note, show] = useState(() => start && settleNotes([start], book)[0])
  const setNote = (next) => (show(next), onType(next))
  const lines = inOrder(book.ingredients).map((line) => ({ ...batchLine(line, batch, { units, measures: recipe.measures }), original: line.original }))
  const waiting = book.ingredients.filter((i) => i.status === 'flagged').length

  const known = notes.find((n) => n.id === note?.id)
  // It may have been moved elsewhere while its text was being changed here.
  const place = (known ?? note)?.on
  async function put(on) {
    const next = { ...note, on, text: note.text.trim() }
    if (!next.text) return
    if (await onNotes(known ? notes.map((n) => (n.id === note.id ? next : n)) : [...notes, next])) setNote(null)
  }
  async function drop() {
    if (await onNotes(notes.filter((n) => n.id !== note.id), 'Note removed.')) setNote(null)
  }
  const editor = () => (
    <form class="editor" onSubmit={(e) => (e.preventDefault(), put(place))} key={note.id}>
      <Choice label="Kind of note" options={kinds} value={note.kind} onChange={(kind) => setNote({ ...note, kind })} />
      <textarea rows={3} aria-label="Note" ref={(el) => el && !el.dataset.ready && ((el.dataset.ready = 'yes'), el.focus())} value={note.text} onInput={(e) => setNote({ ...note, text: e.target.value })} />
      <div class="row">
        <button class="btn go" disabled={!note.text.trim()}>Save note</button>
        <button type="button" class="btn plain" onClick={() => setNote(null)}>Cancel</button>
        {known && <button type="button" class="btn plain" onClick={drop}>Remove</button>}
        {known && isWhole(known) && (
          <button type="button" class="btn plain" disabled={!note.text.trim()} onClick={() => put(place ? null : 'top')}>Move to the {place ? 'end' : 'top'}</button>
        )}
      </div>
    </form>
  )
  const notesOn = (on) => (
    <>
      {notes.filter((n) => n.on === on).map((n) =>
        note?.id === n.id ? editor() : (
          <button key={n.id} class={`note ${n.kind}`} title={children ? undefined : 'Change this note'} disabled={Boolean(note || children)} onClick={() => setNote(n)}>
            {n.kind !== 'story' && <strong>{kinds[n.kind]} </strong>}
            {withFractions(n.text)}
          </button>
        ),
      )}
      {note?.on === on && !known && editor()}
    </>
  )
  const plus = (on, what) =>
    adding && !note && (
      <button class="plus" aria-label={`Add a note to: ${what}`} onClick={() => setNote({ id: newId(), recipeId: recipe.id, on, kind: 'story', text: '' })}>
        +
      </button>
    )
  const spot = (on, name) =>
    adding && !note && (
      <div class="line-row">
        <span>{name}</span>
        {plus(on, name.toLowerCase())}
      </div>
    )
  const hasNotes = (on) => adding || (note && place === on) || notes.some((n) => n.on === on)
  const heading = (rows, i) => rows[i].section && rows[i].section !== rows[i - 1]?.section && <li class="heading"><h3>{rows[i].section}</h3></li>
  const steps = inOrder(book.steps)
  return (
    <>
      <div class="title">
        {recipe.category && <p class="soft">{recipe.category}</p>}
        <h1>{recipe.title}</h1>
        {recipe.intro && <p>{recipe.intro}</p>}
        <p class="facts soft">
          {[['Makes', batchYield(recipe.yield, batch)], ['Prep', recipe.prepTime], ['Cook', recipe.cookTime], ['From', recipe.source]].map(([name, value]) => value && <span key={name}><strong>{name}</strong> {value}</span>)}
        </p>
      </div>
      {children ?? <Print key={JSON.stringify([batch, book, look, units])} book={book} look={look} binder={binder} styles={styles} units={units} batch={batch} disabled={size === 'other' && own === null}>
        <a class="btn" href={linkTo('edit', recipe.id)}>Edit</a>
        <a class="btn" href={linkTo('share', recipe.id)}>Share</a>
        {lines.length > 0 && <a class="btn" href={linkTo('check', recipe.id)}>Check weights {waiting > 0 && <span class="flag">{waiting}</span>}</a>}
        <button class={`btn ${adding ? 'go' : ''}`} onClick={() => setAdding(!adding)}>{adding ? 'Done adding notes' : 'Add a note'}</button>
      </Print>}
      {adding && <p class="soft">Tap + where the note belongs.</p>}
      {hasNotes('top') && (
        <div class="tops">
          {notesOn('top')}
          {spot('top', 'At the top of the recipe')}
        </div>
      )}
      <div class={`two ${adding ? 'adding' : ''}`}>
        <section>
          <h2>Ingredients{batch !== 1 && `: ${batchName(batch).toLowerCase()}`}</h2>
          <ul>
            {lines.map((line, i) => (
              <>
                {heading(lines, i)}
                <li key={line.id}>
                  <div class="line-row">
                    <span>{line.before}{line.grams && <strong>{line.alone && /^$|\($/.test(line.before) ? '' : ' '}{line.grams}</strong>}{line.after}</span>
                    {plus(line.id, line.original)}
                  </div>
                  {line.flag && <p class="flag check">{line.flag}</p>}
                  {notesOn(line.id)}
                </li>
              </>
            ))}
          </ul>
        </section>
        <section>
          <h2>Method</h2>
          <ol>
            {steps.map((step) => (
              <li key={step.id}>
                <div class="line-row">
                  <span>{withFractions(step.text)}</span>
                  {plus(step.id, step.text)}
                </div>
                {notesOn(step.id)}
              </li>
            ))}
          </ol>
          {hasNotes(null) && (
            <div class="whole">
              <h2>Notes</h2>
              {notesOn(null)}
              {spot(null, 'At the end of the recipe')}
            </div>
          )}
        </section>
      </div>
      <section class="batch">
        <div class="field">
          Batch size
          <div class="row">
            <Choice label="Batch size" options={sizes} value={size} onChange={setSize} />
            {size === 'other' && <input type="text" class="times" inputMode="decimal" aria-label="How many times the recipe" placeholder="1.25" value={typedSize} onInput={(e) => setTypedSize(e.target.value)} />}
          </div>
        </div>
        {size === 'other' && own === null && <p class={typedSize.trim() ? 'wrong' : 'soft'}>Type a number from 0.1 to 20, such as 1.25 or 1 1/4.</p>}
        {batch !== 1 && <p class="soft">The ingredients above are now for this batch{children ? '. ' : ', and so is the print. '}{batchNote} {!children && 'Your saved recipe stays the same.'}</p>}
      </section>
      {lines.length > 0 && (
        <UnitChoice kinds={[isDrink(recipe) ? 'drink' : 'food']} units={units} onChange={(next) => (setUnits(next), keepUnits(next))}>
          <small>For every recipe on this device. {!children && 'The recipe stays as you typed it.'}</small>
        </UnitChoice>
      )}
      {books && (
        <div class="field">
          In these books
          <Choice many label="In these books" options={books} value={inBooks} onChange={onBooks} />
        </div>
      )}
    </>
  )
}
