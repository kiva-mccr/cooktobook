// Purpose: one recipe to read, with its notes.
//
// Rules and pitfalls:
// - Lines show what the PDF prints, through the book's own batchLine().
// - The batch size is never saved: the recipe opens as written. It is chosen under
//   the recipe, so the heading above the ingredients names it too.
// - A swap, what can be used instead of an ingredient, is written in the same
//   place as a note, and is a `note` here until it is saved. Its kind is "swap",
//   and `was` is the first row of the swap that is being changed.
import { Fragment } from 'preact'
import { useState } from 'preact/hooks'
import { batchLine, batchName, batchNote, batchYield, byName, withFractions } from '../book/pages.js'
import { parseLine } from '../engine/parse-line.js'
import { inOrder, isDrink, isWhole, newId, rulesOf, settleNotes, withSwaps } from '../engine/recipe.js'
import { suggestSwaps } from '../engine/swaps.js'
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
const Amounts = ({ line }) => <>{line.before}{line.grams && <strong>{line.alone && /^$|\($/.test(line.before) ? '' : ' '}{line.grams}</strong>}{line.after}</>
/** Text that was being typed. A swap that is gone becomes a new one, and without its line a tip. */
function settled(start, book) {
  const [{ was, ...note }] = settleNotes([start], book)
  if (note.kind === 'swap' && note.on === null) return { ...note, kind: 'tip' }
  return was && book.ingredients.some((row) => row.id === was) ? { ...note, was } : note
}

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
// id, and `inBooks` the ids of those this recipe is in. `others` are the recipes it can link to, as
// { key, id, title }. With `children` it can only be read, and they take the
// place of its buttons.
export function Recipe({ book, from = [], look, binder, styles, books, inBooks, onBooks, others = [], start, onType, onNotes, onSwap, children }) {
  const { recipes: [recipe], notes } = book
  const trail = [recipe.id, ...from]
  const [size, setSize] = useState('x1')
  const [typedSize, setTypedSize] = useState('')
  const own = readSize(typedSize)
  const batch = size === 'other' ? own ?? 1 : Number(size.slice(1))
  const [units, setUnits] = useState(myUnits)
  const [adding, setAdding] = useState(false)
  // The note being written. It outlives a reload, but not the line it is on.
  const [note, show] = useState(() => start && settled(start, book))
  const setNote = (next) => (show(next), onType(next))
  const inBatch = (line) => ({ ...batchLine(line, batch, { units, measures: recipe.measures }), original: line.original })
  const lines = withSwaps(book.ingredients).map(({ line, swaps }) => ({ ...inBatch(line), swaps }))
  const waiting = book.ingredients.filter((i) => i.status === 'flagged').length

  const known = notes.find((n) => n.id === note?.id)
  // It may have been moved elsewhere while its text was being changed here.
  const place = (known ?? note)?.on
  const isSwap = note?.kind === 'swap'
  // Only while there is nothing yet: a tap must not replace what someone typed.
  const ideas = isSwap && !note.was && !note.make && !note.text.trim() ? suggestSwaps(book.ingredients.find((row) => row.id === place), rulesOf(recipe)) : []
  const isEmpty = !note?.text.trim() && !(isSwap && note.make)
  async function put(on) {
    if (isEmpty) return
    if (isSwap) return (await onSwap(on, note)) && setNote(null)
    // Without what was chosen while it was still a swap.
    const { make, was, ...plain } = note
    const next = { ...plain, on, text: note.text.trim() }
    if (await onNotes(known ? notes.map((n) => (n.id === note.id ? next : n)) : [...notes, next])) setNote(null)
  }
  async function drop() {
    if (isSwap) return (await onSwap(place, { was: note.was }, 'Swap removed.')) && setNote(null)
    if (await onNotes(notes.filter((n) => n.id !== note.id), 'Note removed.')) setNote(null)
  }
  const editor = () => (
    <form class="editor" onSubmit={(e) => (e.preventDefault(), put(place))} key={note.id}>
      {!note.was && <Choice label="Kind of note" options={!known && lines.some((line) => line.id === place) ? { swap: 'Swap', ...kinds } : kinds} value={note.kind} onChange={(kind) => setNote({ ...note, kind })} />}
      {isSwap && <p>Use instead <small>One ingredient per line, with its amount.</small></p>}
      {ideas.length > 0 && (
        <div class="ideas" role="group" aria-label="Suggested swaps">
          <small>Suggested, tap to use</small>
          {ideas.map(({ parts, source, tip }) => (
            <button key={parts} type="button" class="btn" onClick={() => setNote({ ...note, text: parts.join('\n') })}>
              <span>{parts.join(', ')}{tip && ` (${tip})`} <small>{source}</small></span>
            </button>
          ))}
        </div>
      )}
      <textarea rows={isSwap ? Math.max(2, note.text.split('\n').length) : 3} aria-label={isSwap ? 'Use instead' : 'Note'} ref={(el) => el && !el.dataset.ready && ((el.dataset.ready = 'yes'), el.focus())} value={note.text} onInput={(e) => setNote({ ...note, text: e.target.value })} />
      {isSwap && (others.length > 0 || note.make) && (
        <label class="field">
          Or make it with a recipe
          <select value={note.make ? note.make.link ?? 'gone' : ''} onChange={(e) => setNote({ ...note, make: e.target.value === 'gone' ? { title: note.make.title } : linkOf(e.target.value) })}>
            <option value="">None</option>
            {note.make && !note.make.link && <option value="gone">{note.make.title} (not in your recipes)</option>}
            {[...others].sort((a, b) => byName(a.title, b.title)).map(({ key, title }) => <option key={key} value={key}>{title}</option>)}
          </select>
        </label>
      )}
      <div class="row">
        <button class="btn go" disabled={isEmpty}>Save {isSwap ? 'swap' : 'note'}</button>
        <button type="button" class="btn plain" onClick={() => setNote(null)}>Cancel</button>
        {(known || note.was) && <button type="button" class="btn plain" onClick={drop}>Remove</button>}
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
      {note?.on === on && !known && !note.was && editor()}
    </>
  )
  const linkOf = (key) => {
    const to = others.find((r) => r.key === key)
    return to && { title: to.title, link: to.key }
  }
  const change = (on, [first, ...more]) => {
    const made = first.swap === 'make'
    setNote({ id: newId(), recipeId: recipe.id, on, was: first.id, kind: 'swap', text: made ? '' : [first, ...more].map((row) => row.original).join('\n'), ...(made && { make: { title: first.original, ...(first.link && { link: first.link }) } }) })
  }
  const swapsOn = ({ id, swaps }) => swaps.map((swap) => {
    const [first] = swap
    if (note?.was === first.id && place === id) return editor()
    if (first.swap === 'make') {
      const to = !children && others.find((r) => r.key === first.link)
      return (
        <p key={first.id} class="made">
          <span><b>make it:</b> {to ? <a href={linkTo('recipe', to.id, trail.slice(trail.indexOf(to.id) + 1))}>{to.title}</a> : first.original}</span>
          {adding && !note && <button class="btn plain small" aria-label={`Change the link to ${first.original}`} onClick={() => change(id, swap)}>Change</button>}
        </p>
      )
    }
    const shown = swap.map(inBatch)
    return (
      <Fragment key={first.id}>
        <button class="swap" title={children ? undefined : 'Change this swap'} disabled={Boolean(note || children)} onClick={() => change(id, swap)}>
          <b>or</b> {shown.map((line, i) => <Fragment key={line.id}>{i > 0 && ' + '}<Amounts line={line} /></Fragment>)}
        </button>
        {shown.map((line) => line.flag && <p key={line.id} class="flag check">{line.flag}</p>)}
      </Fragment>
    )
  })
  const plus = (on, what, kind = 'story') =>
    adding && !note && (
      <button class="plus" aria-label={`Add a note${kind === 'swap' ? ' or swap' : ''} to: ${what}`} onClick={() => setNote({ id: newId(), recipeId: recipe.id, on, kind, text: '' })}>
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
        <button class={`btn ${adding ? 'go' : ''}`} onClick={() => setAdding(!adding)}>{adding ? 'Done adding' : 'Add a note or swap'}</button>
      </Print>}
      {adding && <p class="soft">Tap + where it belongs.</p>}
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
                    <span><Amounts line={line} /></span>
                    {plus(line.id, line.original, 'swap')}
                  </div>
                  {line.flag && <p class="flag check">{line.flag}</p>}
                  {swapsOn(line)}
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
