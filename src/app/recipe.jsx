// Purpose: one recipe to read, with its notes.
//
// Rules and pitfalls:
// - Lines show what the book prints, through the book's own printedLine().
import { useState } from 'preact/hooks'
import { printedLine, withFractions } from '../book/pages.js'
import { newId, settleNotes } from '../engine/recipe.js'
import { linkTo } from './app.jsx'

const kinds = { story: 'Story', tip: 'Tip', warning: 'Warning' }

export function Recipe({ book, start, onType, onNotes }) {
  const { recipes: [recipe], notes } = book
  const [adding, setAdding] = useState(false)
  // The note being written. It outlives a reload, but not the line it is on.
  const [note, show] = useState(() => start && settleNotes([start], book)[0])
  const setNote = (next) => (show(next), onType(next))
  const inOrder = (rows) => [...rows].sort((a, b) => a.order - b.order)
  const lines = inOrder(book.ingredients).map((line) => ({ ...printedLine(line), original: line.original }))
  const waiting = book.ingredients.filter((i) => i.status === 'flagged').length

  async function put(e) {
    e.preventDefault()
    const text = note.text.trim()
    if (!text) return
    const known = notes.some((n) => n.id === note.id)
    if (await onNotes(known ? notes.map((n) => (n.id === note.id ? { ...note, text } : n)) : [...notes, { ...note, text }])) setNote(null)
  }
  async function drop() {
    if (await onNotes(notes.filter((n) => n.id !== note.id), 'Note removed.')) setNote(null)
  }
  const editor = () => (
    <form class="editor" onSubmit={put} key={note.id}>
      <div class="choices" role="radiogroup" aria-label="Kind of note">
        {Object.entries(kinds).map(([kind, name]) => (
          <label key={kind}>
            <input type="radio" name="kind" checked={note.kind === kind} onChange={() => setNote({ ...note, kind })} />
            <span>{name}</span>
          </label>
        ))}
      </div>
      <textarea rows={3} aria-label="Note" ref={(el) => el && !el.dataset.ready && ((el.dataset.ready = 'yes'), el.focus())} value={note.text} onInput={(e) => setNote({ ...note, text: e.target.value })} />
      <div class="row">
        <button class="btn go" disabled={!note.text.trim()}>Save note</button>
        <button type="button" class="btn plain" onClick={() => setNote(null)}>Cancel</button>
        {notes.some((n) => n.id === note.id) && <button type="button" class="btn plain" onClick={drop}>Remove</button>}
      </div>
    </form>
  )
  const notesOn = (on) => (
    <>
      {notes.filter((n) => n.on === on).map((n) =>
        note?.id === n.id ? editor() : (
          <button key={n.id} class={`note ${n.kind}`} title="Change this note" disabled={Boolean(note)} onClick={() => setNote(n)}>
            {n.kind !== 'story' && <strong>{kinds[n.kind]} </strong>}
            {withFractions(n.text)}
          </button>
        ),
      )}
      {note?.on === on && !notes.some((n) => n.id === note.id) && editor()}
    </>
  )
  const plus = (on, what) =>
    adding && !note && (
      <button class="plus" aria-label={`Add a note to: ${what}`} onClick={() => setNote({ id: newId(), recipeId: recipe.id, on, kind: 'story', text: '' })}>
        +
      </button>
    )
  const heading = (rows, i) => rows[i].section && rows[i].section !== rows[i - 1]?.section && <li class="heading"><h3>{rows[i].section}</h3></li>
  const steps = inOrder(book.steps)
  return (
    <>
      <div class="title">
        {recipe.category && <p class="soft">{recipe.category}</p>}
        <h1>{recipe.title}</h1>
        {recipe.intro && <p>{recipe.intro}</p>}
        <p class="facts soft">
          {[['Makes', recipe.yield], ['Prep', recipe.prepTime], ['Cook', recipe.cookTime], ['From', recipe.source]].map(([name, value]) => value && <span key={name}><strong>{name}</strong> {value}</span>)}
        </p>
      </div>
      <div class="row">
        <a class="btn" href={linkTo('edit', recipe.id)}>Edit</a>
        {lines.length > 0 && <a class="btn" href={linkTo('check', recipe.id)}>Check weights {waiting > 0 && <span class="flag">{waiting}</span>}</a>}
        <button class={`btn ${adding ? 'go' : ''}`} onClick={() => setAdding(!adding)}>{adding ? 'Done adding notes' : 'Add a note'}</button>
      </div>
      {adding && <p class="soft">Tap + beside the line the note belongs to.</p>}
      <div class={`two ${adding ? 'adding' : ''}`}>
        <section>
          <h2>Ingredients</h2>
          <ul>
            {lines.map((line, i) => (
              <>
                {heading(lines, i)}
                <li key={line.id}>
                  <div class="line-row">
                    <span>{line.before}{line.grams && <strong> {line.grams}</strong>}{line.after}</span>
                    {plus(line.id, line.original)}
                  </div>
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
          {(adding || note?.on === null || notes.some((n) => n.on === null)) && (
            <div class="whole">
              <div class="line-row">
                <h2>About the whole recipe</h2>
                {plus(null, 'the whole recipe')}
              </div>
              {notesOn(null)}
            </div>
          )}
        </section>
      </div>
    </>
  )
}
