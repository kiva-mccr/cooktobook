// Purpose: typing a recipe in, and editing one as text.
//
// Rules and pitfalls:
// - The form remembers which version of the recipe its text came from, because
//   another tab may save the recipe while this form is open.
// - `checked` is the text whose weights need no new check. While the ingredients
//   are the same as in it, the form saves by itself, with `onSave`.
// - `bring` draws the box for pasting and opening a file. It is told whether the
//   form is empty, because what is brought in must not replace what is typed.
// - `notes` came with a pasted recipe. They are not typed here, only shown.
import { useState } from 'preact/hooks'
import { Choice } from './choice.jsx'

const blank = { title: '', intro: '', category: '', yield: '', prepTime: '', cookTime: '', source: '', measures: 'us', kind: 'food', ingredients: '', steps: '' }

/** Whether anything was typed. The choices that are always set do not count. */
export const isTyped = (text) => Object.entries(text ?? {}).some(([name, value]) => !['measures', 'kind'].includes(name) && value.trim())

// These parts are also used in lines.jsx. `field` gives the name, value and onInput of a field.
export const Short = ({ field, name, label, hint }) => (
  <label class="field">
    {label}
    <input type="text" placeholder={hint} {...field(name)} />
  </label>
)
export const Kind = ({ text, field }) => (
  <div class="field">
    This recipe is a
    <Choice label="This recipe is a" options={{ food: 'Food', drink: 'Drink' }} value={text.kind} onChange={(kind) => field('kind').onInput({ target: { value: kind } })} />
    {text.kind === 'drink' && <small>“oz” means fluid ounces.</small>}
  </div>
)
export const Facts = ({ field, categories }) => (
  <>
    <div class="three">
      <label class="field">
        Chapter
        <input type="text" list="chapters" placeholder="Breads" {...field('category')} />
      </label>
      <Short field={field} name="yield" label="Makes" hint="12 rolls" />
      <Short field={field} name="prepTime" label="Prep time" hint="20 min" />
      <Short field={field} name="cookTime" label="Cook time" hint="30 min" />
      <Short field={field} name="source" label="From" hint="Aunt Jo" />
      <label class="field">
        Cups and spoons
        <select {...field('measures')}>
          <option value="us">US</option>
          <option value="metric">Metric</option>
          <option value="australian">Australian</option>
        </select>
      </label>
    </div>
    <datalist id="chapters">{categories.map((name) => <option key={name} value={name} />)}</datalist>
  </>
)

export function Form({ bring, notes = [], onNotes, start, book, categories, checked, onType, onNext, onSave, onCancel, onDelete }) {
  const [text, setText] = useState({ ...blank, ...start })
  const [from] = useState(book)
  const [missing, setMissing] = useState(false)
  const [kept, setKept] = useState(notes)
  const drop = (i) => {
    const left = kept.toSpliced(i, 1)
    setKept(left)
    onNotes(left)
  }
  const field = (name) => ({
    name,
    value: text[name],
    onInput(e) {
      const next = { ...text, [name]: e.target.value }
      setText(next)
      onType(next, from)
    },
  })
  const same = Boolean(checked) && ['ingredients', 'measures', 'kind'].every((name) => text[name].trim() === (checked[name] ?? blank[name]).trim())
  const [saving, setSaving] = useState(false)
  async function submit(e) {
    e.preventDefault()
    if (!text.title.trim()) {
      setMissing(true)
      return e.target.elements.title.focus()
    }
    const typed = Object.fromEntries(Object.entries(text).map(([name, value]) => [name, value.trim()]))
    if (!same) return onNext(typed, from)
    setSaving(true)
    await onSave(typed, from)
    setSaving(false)
  }
  return (
    <>
      <h1>{onDelete ? 'Edit recipe' : 'Add a recipe'}</h1>
      {bring && bring(!isTyped(text))}
      <form class="form" onSubmit={submit} noValidate>
        <label class="field">
          Title
          <input type="text" aria-invalid={missing && !text.title.trim()} {...field('title')} />
          {missing && !text.title.trim() && <small class="wrong">Give the recipe a title.</small>}
        </label>
        <Kind {...{ text, field }} />
        <label class="field">
          Ingredients
          <small>One per line, however you write them. For a heading, end the line with a colon, like “For the icing:”. Start a line with “or” for what can be used instead.</small>
          <textarea rows={9} {...field('ingredients')} />
        </label>
        <label class="field">
          Method
          <small>One step per line, without numbers.</small>
          <textarea rows={8} {...field('steps')} />
        </label>
        <Facts {...{ field, categories }} />
        <Short field={field} name="intro" label="A line about it" />
        {kept.length > 0 && (
          <div class="field">
            {kept.length === 1 ? 'Its note' : 'Its notes'}
            {kept.map((note, i) => <p key={i} class="row"><small>{note}</small> <button type="button" class="btn plain" aria-label={`Leave out the note “${note}”`} onClick={() => drop(i)}>Leave out</button></p>)}
          </div>
        )}
        <div class="bar row">
          <button class="btn go" disabled={saving}>{same ? 'Save recipe' : 'Next: check the weights'}</button>
          <button type="button" class="btn plain" onClick={onCancel}>Cancel</button>
          {onDelete && <button type="button" class="btn plain" onClick={onDelete}>Delete recipe</button>}
        </div>
      </form>
    </>
  )
}
