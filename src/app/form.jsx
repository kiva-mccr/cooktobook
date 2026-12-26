// Purpose: typing a recipe in, and editing one.
//
// Rules and pitfalls:
// - The form remembers which version of the recipe its text came from, because
//   another tab may save the recipe while this form is open.
// - `checked` is the text whose weights need no new check. While the ingredients
//   are the same as in it, the form saves by itself, with `onSave`.
import { useState } from 'preact/hooks'
import { Choice } from './choice.jsx'

const blank = { title: '', intro: '', category: '', yield: '', prepTime: '', cookTime: '', source: '', measures: 'us', kind: 'food', ingredients: '', steps: '' }

export function Form({ start, book, categories, checked, onType, onNext, onSave, onCancel, onDelete }) {
  const [text, setText] = useState({ ...blank, ...start })
  const [from] = useState(book)
  const [missing, setMissing] = useState(false)
  const field = (name) => ({
    name,
    value: text[name],
    onInput(e) {
      const next = { ...text, [name]: e.target.value }
      setText(next)
      onType(next, from)
    },
  })
  const short = (name, label, hint) => (
    <label class="field">
      {label}
      <input type="text" placeholder={hint} {...field(name)} />
    </label>
  )
  const same = Boolean(checked) && ['ingredients', 'measures', 'kind'].every((name) => text[name].trim() === checked[name].trim())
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
      <form class="form" onSubmit={submit} noValidate>
        <label class="field">
          Title
          <input type="text" aria-invalid={missing && !text.title.trim()} {...field('title')} />
          {missing && !text.title.trim() && <small class="wrong">Give the recipe a title.</small>}
        </label>
        <div class="field">
          This recipe is a
          <Choice label="This recipe is a" options={{ food: 'Food', drink: 'Drink' }} value={text.kind} onChange={(kind) => field('kind').onInput({ target: { value: kind } })} />
          {text.kind === 'drink' && <small>“oz” means fluid ounces.</small>}
        </div>
        <label class="field">
          Ingredients
          <small>One per line, however you write them. For a heading, end the line with a colon, like “For the icing:”.</small>
          <textarea rows={9} {...field('ingredients')} />
        </label>
        <label class="field">
          Method
          <small>One step per line, without numbers.</small>
          <textarea rows={8} {...field('steps')} />
        </label>
        <div class="three">
          <label class="field">
            Chapter
            <input type="text" list="chapters" placeholder="Breads" {...field('category')} />
          </label>
          {short('yield', 'Makes', '12 rolls')}
          {short('prepTime', 'Prep time', '20 min')}
          {short('cookTime', 'Cook time', '30 min')}
          {short('source', 'From', 'Aunt Jo')}
          <label class="field">
            Cups and spoons
            <select {...field('measures')}>
              <option value="us">US</option>
              <option value="metric">Metric</option>
              <option value="australian">Australian</option>
            </select>
          </label>
        </div>
        {short('intro', 'A line about it')}
        <datalist id="chapters">{categories.map((name) => <option key={name} value={name} />)}</datalist>
        <div class="bar row">
          <button class="btn go" disabled={saving}>{same ? 'Save recipe' : 'Next: check the weights'}</button>
          <button type="button" class="btn plain" onClick={onCancel}>Cancel</button>
          {onDelete && <button type="button" class="btn plain" onClick={onDelete}>Delete recipe</button>}
        </div>
      </form>
    </>
  )
}
