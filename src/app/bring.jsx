// Purpose: bringing in recipes that are already written down: pasting or opening
// them, looking over what was found, and correcting it.
//
// Rules and pitfalls:
// - Nothing is saved before "Add". Everything found is in the list, also what
//   does not look like a recipe, so that nothing goes missing unseen.
// - Changing a kind to or from Title splits or joins recipes. That happens on
//   leaving the page, not while lines are being corrected.
import { useEffect, useRef, useState } from 'preact/hooks'
import { isOn, kinds, oddity, titleOf } from '../engine/sort-text.js'
import { counted } from './select.jsx'

const OpenFile = ({ onFile }) => (
  <label class="btn">
    Open a Word file
    <input type="file" accept=".docx,.txt,.md,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" onChange={(e) => (e.target.files[0] && onFile(e.target.files[0]), (e.target.value = ''))} />
  </label>
)

/** `waiting` is how many recipes were brought in before and not added yet. */
export const BringBox = ({ empty, waiting, onFile }) =>
  (empty || waiting > 0) && (
    <div class="bring">
      <p><strong>{waiting ? `${counted(waiting)} waiting to be added.` : 'Have it written down already?'}</strong> {!waiting && <small>One recipe or a whole collection.</small>}</p>
      <div class="row">
        {waiting > 0 && <a class="btn" href="#found">Go on with {waiting === 1 ? 'it' : 'them'}</a>}
        {empty && <a class="btn" href="#paste">Paste text</a>}
        {empty && <OpenFile onFile={onFile} />}
      </div>
    </div>
  )

export function Paste({ start, onType, onNext }) {
  const [text, setText] = useState(start)
  const field = useRef()
  const submit = (e) => (e.preventDefault(), text.trim() ? onNext(text) : field.current.focus())
  return (
    <>
      <h1>Paste text</h1>
      <form class="form" onSubmit={submit}>
        <label class="field">
          Your text
          <small>One recipe or many. You check it before it is saved.</small>
          <textarea rows={14} ref={field} value={text} onInput={(e) => (setText(e.target.value), onType(e.target.value))} />
        </label>
        <div class="bar row">
          <button class="btn go">Next: check it</button>
          <a class="btn plain" href="#add">Cancel</a>
        </div>
      </form>
    </>
  )
}

const nameOf = (recipe) => titleOf(recipe) || recipe.lines[0].text
const count = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`

let looked = -1 // which one was opened, to come back to it

export function Found({ recipes, have, onChange, onAdd, onCancel }) {
  const list = useRef()
  useEffect(() => {
    list.current.querySelector(`#look-${looked}`)?.scrollIntoView?.({ block: 'center' })
    looked = -1
  }, [])
  const odd = recipes.map((r) => oddity(r, have))
  const on = recipes.filter((r) => isOn(r, have))
  const strange = odd.filter(Boolean).length
  const groups = []
  recipes.forEach((r, i) => (groups.at(-1)?.chapter === r.chapter ? groups.at(-1).rows.push(i) : groups.push({ chapter: r.chapter, rows: [i] })))
  return (
    <>
      <div class="title">
        <h1>{counted(recipes.length)} found</h1>
        <p class="narrow">Nothing is saved yet.{strange > 0 && <strong> {strange} {strange === 1 ? 'is' : 'are'} worth a look before you add them.</strong>}</p>
      </div>
      <div ref={list}>
        {groups.map(({ chapter, rows }, g) => (
          <section class="group" key={g}>
            <h2>{chapter || 'No chapter'}</h2>
            <ul class="found">
              {rows.map((i) => (
                <li key={i}>
                  <input type="checkbox" id={`on-${i}`} checked={isOn(recipes[i], have)} onChange={() => onChange(recipes.with(i, { ...recipes[i], on: !isOn(recipes[i], have) }))} />
                  <label for={`on-${i}`}>
                    <b>{nameOf(recipes[i])}</b>
                    <small class={odd[i] && 'odd'}>{odd[i] || count(recipes[i].lines.filter((l) => l.kind === 'ingredient').length, 'ingredient')}</small>
                  </label>
                  <a class="btn" id={`look-${i}`} href={`#found/${i + 1}`} aria-label={`Look at ${nameOf(recipes[i])}`} onClick={() => ((looked = i), onChange(recipes))}>Look</a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div class="bar row">
        <button class="btn go" disabled={!on.length} onClick={() => onAdd(recipes)}>Add {counted(on.length)}</button>
        <button class="btn plain" onClick={onCancel}>Cancel</button>
      </div>
    </>
  )
}

export function SortLines({ recipe, only, first, onChange, onNext }) {
  const { lines } = recipe
  const titles = lines.filter((l) => l.kind === 'title').length
  const hint = titles > 1 ? 'A second title makes a second recipe.' : titles === 0 && (first ? 'Choose which line is the title.' : 'Without a title, these lines join the recipe above.')
  return (
    <>
      <div class="title">
        <h1>{only ? 'Is this right?' : nameOf(recipe)}</h1>
        <p class="narrow">Each line has been sorted. Change any that is wrong. <strong role="status">{hint}</strong></p>
      </div>
      <ul class="tagged">
        {lines.map((line, i) => (
          <li key={i}>
            <select value={line.kind} aria-label={`What is “${line.text}”?`} onChange={(e) => onChange(lines.with(i, { ...line, kind: e.target.value }))}>
              {Object.entries(kinds).map(([kind, name]) => <option key={kind} value={kind}>{name}</option>)}
            </select>
            <span class={line.kind}>{line.text}</span>
          </li>
        ))}
      </ul>
      <div class="bar row">
        <button class="btn go" onClick={onNext}>{only ? (titles > 1 ? 'Next' : 'Next: check the weights') : 'Done'}</button>
      </div>
    </>
  )
}
