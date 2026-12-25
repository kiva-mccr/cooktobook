// Purpose: choosing how the book looks, and making the PDF.
//
// Rules and pitfalls:
// - The page shown beside the settings is a picture of a sample recipe, because
//   the real one needs the 11 MB typesetter. Make the pictures again with
//   `npm run previews` when the book's design changes; a test reminds you.
// - Each picture file holds eight pages, one for each set of notes.
import { useEffect, useRef, useState } from 'preact/hooks'
import { haveTypst } from '../book/typesetter.js'
import { Choice } from './choice.jsx'

const pictures = import.meta.glob('./previews/*.webp', { query: '?url', import: 'default', eager: true })
const kinds = ['story', 'tip', 'warning']
const byName = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true })

const usual = { title: 'Our recipes', subtitle: '', style: 'kitchen-legible', paper: 'us-letter', binding: 'binder', notes: kinds }
function remembered() {
  try {
    return { ...usual, ...JSON.parse(localStorage.getItem('book')) }
  } catch {
    return usual
  }
}

export function Book({ book }) {
  const [look, setLook] = useState(remembered)
  const [choosing, setChoosing] = useState(false)
  const [without, setWithout] = useState([])
  const [state, setState] = useState({}) // { step: 'getting' | 'setting' | 'ready' | 'failed', share, url }
  const [have, setHave] = useState(true)
  const run = useRef(0)
  useEffect(() => {
    haveTypst().then(setHave)
    return () => run.current++
  }, [])
  useEffect(() => () => state.url && URL.revokeObjectURL(state.url), [state.url])

  // A changed setting makes the finished PDF out of date.
  const again = () => (run.current++, setState({}))
  const change = (part) => {
    const next = { ...look, ...part }
    setLook(next)
    again()
    try {
      localStorage.setItem('book', JSON.stringify(next))
    } catch {}
  }
  const field = (name) => ({ value: look[name], onInput: (e) => change({ [name]: e.target.value }) })

  const recipes = [...book.recipes].sort((a, b) => !a.category.trim() - !b.category.trim() || byName(a.category.trim(), b.category.trim()) || byName(a.title, b.title))
  const chosen = choosing ? recipes.filter((r) => !without.includes(r.id)) : recipes
  const ids = new Set(chosen.map((r) => r.id))
  const waiting = book.ingredients.filter((line) => ids.has(line.recipeId) && line.status === 'flagged').length

  async function make() {
    const mine = ++run.current
    const show = (next) => mine === run.current && setState(next)
    show({ step: 'getting', share: 0 })
    try {
      const { makePdf } = await import('../book/pdf.js')
      const date = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
      const part = (list) => list.filter((row) => ids.has(row.recipeId))
      const pages = { recipes: chosen, ingredients: part(book.ingredients), steps: part(book.steps), notes: part(book.notes) }
      const pdf = await makePdf(pages, { ...look, title: look.title.trim() || usual.title, date }, (share) => show(share < 1 ? { step: 'getting', share } : { step: 'setting' }))
      if (mine !== run.current) return
      setHave(true)
      show({ step: 'ready', url: URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' })) })
    } catch (error) {
      console.error(error)
      show({ step: 'failed' })
    }
  }

  const page = kinds.reduce((sum, kind, i) => sum + (look.notes.includes(kind) ? 2 ** i : 0), 0)
  const file = `${(look.title.trim() || usual.title).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'recipes'}.pdf`
  return (
    <>
      <h1>Make a book</h1>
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
          <div class="field">
            Notes to print
            <Choice many label="Notes to print" options={{ story: 'Stories', tip: 'Tips', warning: 'Warnings' }} value={look.notes} onChange={(notes) => change({ notes })} />
          </div>
          <div class="field" role="status">
            {state.step === 'ready' ? (
              <>
                <p><strong>Your book is ready.</strong></p>
                <a class="btn go" href={state.url} download={file}>Download PDF</a>
              </>
            ) : state.step === 'getting' || state.step === 'setting' ? (
              <>
                <p>{state.step === 'setting' || have ? 'Setting the pages…' : `Getting the typesetter, 11 MB: ${Math.floor(state.share * 100)}%`}</p>
                <progress max="1" value={state.step === 'setting' || have ? undefined : state.share} aria-label="Progress" />
              </>
            ) : (
              <>
                {state.step === 'failed' && <p class="wrong">The PDF could not be made. Check the connection, reload the page and try again.</p>}
                <button class="btn go" disabled={!chosen.length} onClick={make}>Make the PDF</button>
                {!chosen.length && <small>Choose at least one recipe.</small>}
                {!have && <small>The first book on this device downloads 11 MB, once. After that it works offline.</small>}
                {waiting > 0 && <small>{waiting === 1 ? '1 line is' : `${waiting} lines are`} still waiting to be checked, and will print without a weight.</small>}
              </>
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
