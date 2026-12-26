// Purpose: choosing how the book looks, and making the PDF.
//
// Rules and pitfalls:
// - The page shown beside the settings is a picture of a sample recipe, because
//   the real one needs the 11 MB typesetter. Make the pictures again with
//   `npm run previews` when the book's design changes; a test reminds you.
// - Each picture file holds eight pages, one for each set of notes.
import { useRef, useState } from 'preact/hooks'
import { byName } from '../book/pages.js'
import { all, first, usualName } from './books.js'
import { Filed } from './changes.jsx'
import { Choice } from './choice.jsx'
import { fileName, MakeButton, useMaker } from './maker.jsx'
import { isDrink } from '../engine/recipe.js'
import { myUnits, UnitChoice } from './units.jsx'

const pictures = import.meta.glob('./previews/*.webp', { query: '?url', import: 'default', eager: true })
const kinds = ['story', 'tip', 'warning']

const usual = { title: usualName, subtitle: '', style: 'kitchen-legible', paper: 'us-letter', binding: 'binder', sections: 'none', notes: kinds }
const aboutSections = ({ sections, binding }) => {
  if (sections === 'none') return 'A page before each chapter, such as Appetizers.'
  if (sections === 'list' && binding === 'binder') return 'Adds no pages: the contents sheet of each chapter moves to the front of that chapter.'
  return 'Adds one page before each chapter. The contents stay at the front.'
}
const slot = (id) => (id === first ? 'book' : `book ${id}`)
const saved = (id) => {
  try {
    return JSON.parse(localStorage.getItem(slot(id))) ?? {}
  } catch {
    return {}
  }
}
/** How this book looked last time. A new one starts in the first book's style. */
export function remembered(id = first) {
  const { style = usual.style, paper = usual.paper } = saved(first)
  return { ...usual, style, paper, ...saved(id) }
}

// `inBinder` are the ids of the recipes in the printed binder. The title of a
// book is also its name, so changing one changes the other.
export function Book({ id = first, name, onName, book, binder, inBinder = [], onMade, onFiled, onHave }) {
  const [look, setLook] = useState(() => ({ ...remembered(id), ...(name && { title: name }) }))
  const [choosing, setChoosing] = useState(false)
  const [without, setWithout] = useState([])
  const maker = useMaker()
  // Not at every key, and also when this screen closes meanwhile.
  const timer = useRef()
  function rename(name) {
    clearTimeout(timer.current)
    if (name && onName) timer.current = setTimeout(() => onName(name), 400)
  }

  // A changed setting makes the finished PDF out of date.
  const { again } = maker
  const change = (part) => {
    const next = { ...look, ...part }
    setLook(next)
    again()
    try {
      localStorage.setItem(slot(id), JSON.stringify(next))
    } catch {}
  }
  const field = (part) => ({ value: look[part], onInput: (e) => (change({ [part]: e.target.value }), part === 'title' && rename(e.target.value.trim())) })
  const units = look.units ?? myUnits()
  const title = look.title.trim() || name || usual.title

  const recipes = [...book.recipes].sort((a, b) => !a.category.trim() - !b.category.trim() || byName(a.category.trim(), b.category.trim()) || byName(a.title, b.title))
  const chosen = choosing ? recipes.filter((r) => !without.includes(r.id)) : recipes
  const ids = new Set(chosen.map((r) => r.id))
  const waiting = book.ingredients.filter((line) => ids.has(line.recipeId) && line.status === 'flagged').length

  // A PDF without some of the sheets in the binder is something else, such as a
  // gift booklet, so it never replaces what is known about the binder.
  const isBinder = look.binding === 'binder' && Boolean(onMade) && (!binder?.now || inBinder.every((id) => ids.has(id)))
  const made = useRef() // what this PDF holds
  async function make() {
    const date = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    const part = (list) => list.filter((row) => ids.has(row.recipeId))
    const pages = { recipes: chosen, ingredients: part(book.ingredients), steps: part(book.steps), notes: part(book.notes) }
    if ((await maker.make(pages, { ...look, units, title, date })) && isBinder) made.current = onMade([...ids], { ...look, units })
  }

  const page = kinds.reduce((sum, kind, i) => sum + (look.notes.includes(kind) ? 2 ** i : 0), 0)
  return (
    <>
      <h1>Print this book</h1>
      {id === all.id && <p class="narrow">Every recipe from all your books, as one book. A recipe that is in two books prints once.</p>}
      <div class="make">
        <div class="form">
          <label class="field">Title<input type="text" {...field('title')} /></label>
          <label class="field">Line under the title<input type="text" placeholder="Recipes from our family" {...field('subtitle')} /></label>
          <div class="field">
            Recipes
            <Choice label="Recipes" options={{ all: `All ${recipes.length}`, some: 'Choose' }} value={choosing ? 'some' : 'all'} onChange={(v) => (setChoosing(v === 'some'), again())} />
            {choosing && <Choice many label="Which recipes" options={Object.fromEntries(recipes.map((r) => [r.id, r.title]))} value={chosen.map((r) => r.id)} onChange={(on) => (setWithout(recipes.map((r) => r.id).filter((id) => !on.includes(id))), again())} />}
          </div>
          <div class="field">
            Type style
            <Choice label="Type style" options={{ 'kitchen-legible': 'Kitchen legible', editorial: 'Editorial' }} value={look.style} onChange={(style) => change({ style })} />
          </div>
          <div class="field">
            Paper
            <Choice label="Paper" options={{ 'us-letter': 'Letter', a4: 'A4' }} value={look.paper} onChange={(paper) => change({ paper })} />
          </div>
          <div class="field">
            It will live in
            <Choice label="It will live in" options={{ binder: 'A binder', bound: 'A bound book' }} value={look.binding} onChange={(binding) => change({ binding })} />
            <small>{look.binding === 'binder' ? 'No page numbers, so you can swap or add a page later. Print on one side.' : 'Page numbers run through the whole book.'}</small>
          </div>
          <UnitChoice kinds={['food', 'drink'].filter((kind) => recipes.some((r) => isDrink(r) === (kind === 'drink')))} units={units} onChange={(units) => change({ units })} />
          <div class="field">
            Section pages
            <Choice label="Section pages" options={{ none: 'None', name: 'Name only', list: 'Name and recipes' }} value={look.sections} onChange={(sections) => change({ sections })} />
            <small>{aboutSections(look)}</small>
          </div>
          <div class="field">
            Notes to print
            <Choice many label="Notes to print" options={{ story: 'Stories', tip: 'Tips', warning: 'Warnings' }} value={look.notes} onChange={(notes) => change({ notes })} />
          </div>
          <div class="field" role="status">
            {maker.state.step === 'ready' ? (
              <>
                <p><strong>Your book is ready.</strong></p>
                <div class="row">
                  <a class="btn go" href={maker.state.url} download={fileName(title)}>Download PDF</a>
                  {isBinder && <Filed onFiled={() => onFiled(made.current)} />}
                </div>
                {isBinder && <small>Tap the second button once it is printed. After that, you can print only what changes.</small>}
              </>
            ) : (
              <MakeButton maker={maker} disabled={!chosen.length} onClick={make}>
                {!chosen.length && <small>Choose at least one recipe.</small>}
                {waiting > 0 && <small>{waiting === 1 ? '1 line is' : `${waiting} lines are`} still waiting to be checked, and will print without a weight.</small>}
                {isBinder && !binder?.now && !binder?.made && chosen.length > 0 && (
                  <>
                    <small>Already printed these in this style, and nothing changed since?</small>
                    <div class="row"><button class="btn" onClick={() => onHave([...ids], { ...look, units })}>My binder is up to date</button></div>
                  </>
                )}
              </MakeButton>
            )}
          </div>
        </div>
        <figure>
          <div class="page" role="img" aria-label="A sample page in this style" style={{ aspectRatio: look.paper === 'a4' ? '210 / 297' : '8.5 / 11', backgroundImage: `url(${pictures[`./previews/${look.style}-${look.paper}-${look.binding}.webp`]})`, backgroundPosition: `0 ${(page / 7) * 100}%` }} />
          <figcaption class="soft">A sample page in this style.</figcaption>
        </figure>
      </div>
    </>
  )
}
