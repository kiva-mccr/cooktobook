// Notes: book.jsx.md
import { useEffect, useRef, useState } from 'preact/hooks'
import { byName } from '../book/pages.js'
import { choicesOf, readyStyles, usualStyle } from '../book/style.js'
import { isDrink } from '../engine/recipe.js'
import { all, first, usualName } from './books.js'
import { Filed } from './changes.jsx'
import { Choice } from './choice.jsx'
import { fileName, FirstTime, MakeButton, useMaker, Waiting } from './maker.jsx'
import { OwnPages } from './own-pages.jsx'
import { recall, remember } from './remember.js'
import { myUnits, UnitChoice } from './units.jsx'

const pictures = import.meta.glob('./previews/*.webp', { query: '?url', import: 'default', eager: true })
const kinds = ['story', 'tip', 'warning']

const usual = {
  title: usualName,
  subtitle: '',
  style: usualStyle,
  paper: 'us-letter',
  binding: 'binder',
  sections: 'none',
  notes: kinds,
  lines: false,
}
const aboutSections = ({ sections, binding }) => {
  if (sections === 'none') return 'A page before each chapter, such as Appetizers.'
  if (sections === 'list' && binding === 'binder')
    return 'Adds no pages: the contents sheet of each chapter moves to the front of that chapter.'
  return 'Adds one page before each chapter. The contents stay at the front.'
}
const slot = (id) => (id === first ? 'book' : `book ${id}`)
const saved = (id) => recall(slot(id)) ?? {}
const nameOf = (style) => style?.id ?? style
/** `look` in the style that the book wears, with the units of that style when it was chosen on another device. */
function dressed(look, wear, styles, printed) {
  if (!wear || wear === nameOf(look.style)) return look
  const mine = styles.find((s) => s.id === wear)
  const style = mine ?? (printed?.id === wear ? printed : undefined)
  return { ...look, style: mine || !style ? wear : style, ...(style && { units: style.units }) }
}
/** How this book looked last time, in the style it `wears`. A new one starts with the choices made last. */
export function remembered(id = first, binder, { wears = {}, styles = [] } = {}) {
  const { style = usual.style, paper = usual.paper } = saved(first)
  const printed = binder?.now ?? binder?.made
  const look = { ...usual, style, paper, ...recall('last look'), ...(printed && { ...printed.look, binding: 'binder' }), ...saved(id) }
  return dressed(look, wears[id], styles, printed?.look.style)
}
/** The style itself. One that is gone becomes the usual one. */
export function styleOf(style, styles = []) {
  if (Object.hasOwn(readyStyles, style?.id ?? style)) return style
  return styles.find((s) => s.id === (style?.id ?? style)) ?? (style?.id ? style : usual.style)
}
/** Makes this the style of a book from now on. */
export function useStyle(id, { id: style, units }) {
  remember(slot(id), { ...saved(id), style, units })
  remember('last look', { ...recall('last look'), style })
}
/** What a new style starts from. */
export function newStyle(id, binder, { wears, styles }) {
  const look = remembered(id, binder, { wears, styles })
  const style = styleOf(look.style, styles)
  const { font, ...choices } = choicesOf[style] ?? style
  return { ...choices, id: crypto.randomUUID(), name: 'My style', changed: new Date().toISOString(), units: look.units ?? myUnits() }
}
const papers = { 'us-letter': 'Letter', a4: 'A4' }
const noteNames = { story: 'Stories', tip: 'Tips', warning: 'Warnings' }
/** The choices that are folded away, in a few words. */
function inWords({ paper, sections, notes, lines }, style) {
  const kept =
    notes.length === kinds.length
      ? 'all notes'
      : kinds
          .filter((kind) => notes.includes(kind))
          .map((kind) => noteNames[kind].toLowerCase())
          .join(' and ') || 'no notes'
  return `${style}, ${papers[paper]}, ${sections === 'none' ? 'no chapter pages' : 'chapter pages'}, ${kept}${lines ? ', lines to write on' : ''}.`
}

/** The recipes that `some` link to, also by way of another, and that are not among them. */
function reached(some, { recipes, ingredients }) {
  const links = ingredients.filter((row) => row.to)
  const seen = new Set(some.map((r) => r.id))
  // A set also goes over what is added on the way.
  for (const id of seen) for (const row of links) if (row.recipeId === id) seen.add(row.to)
  return recipes.filter((r) => seen.has(r.id) && !some.includes(r))
}

// `linked` are the ids of recipes in `book` that are not in this book themselves, but that others in it link
// to. `inBinder` are the ids of the recipes in the printed binder, and `keyOf` gives
// the key of a recipe's record. The title of a
// book is also its name, so changing one changes the other.
export function Book({
  id = first,
  styles: mine = [],
  wears,
  onWear,
  onStyle,
  name,
  onName,
  book,
  linked = [],
  binder,
  keyOf = (recipe) => recipe,
  inBinder = [],
  onMade,
  onFiled,
  onHave,
}) {
  const [look, setLook] = useState(() => ({ ...remembered(id, binder, { wears, styles: mine }), ...(name && { title: name }) }))
  const style = styleOf(look.style, mine)
  // The binder may be in a style that is not on this device, or deleted.
  const styles = style.id && !mine.some((s) => s.id === style.id) ? [...mine, style] : mine
  const [without, setWithout] = useState(() => {
    const gone = recall(`without ${id}`) ?? []
    return book.recipes.map((r) => r.id).filter((r) => gone.includes(keyOf(r)))
  })
  const [choosing, setChoosing] = useState(without.length > 0)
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
    keepLook(next, 'style' in part)
  }
  // Another device or tab chose a style for this book.
  const wear = wears?.[id]
  useEffect(() => {
    if (!wear || wear === nameOf(look.style)) return
    setLook((now) => dressed(now, wear, mine, binder?.now?.look.style))
    again()
  }, [wear])
  // `chosen`: the style itself was, or the book is printed in it. Another choice says
  // nothing about the style, and must not win from one chosen on another device.
  function keepLook(now, chosen) {
    // A style that only the binder has is kept whole, or it would be lost.
    const whole = styleOf(now.style, styles)
    const next = { ...now, style: mine.includes(whole) ? whole.id : whole }
    remember(slot(id), next)
    if (chosen && nameOf(next.style) !== wear) onWear?.(nameOf(next.style))
    const { title, subtitle, units, ...choices } = next
    remember('last look', choices)
  }
  const leaveOut = (ids) => (setWithout(ids), remember(`without ${id}`, ids.length ? ids.map(keyOf) : null), again())
  const field = (part) => ({
    value: look[part],
    onInput: (e) => (change({ [part]: e.target.value }), part === 'title' && rename(e.target.value.trim())),
  })
  const units = look.units ?? style.units ?? myUnits()
  const title = look.title.trim() || name || usual.title

  const recipes = book.recipes
    .filter((r) => !linked.includes(r.id))
    .sort((a, b) => !a.category.trim() - !b.category.trim() || byName(a.category.trim(), b.category.trim()) || byName(a.title, b.title))
  const picked = choosing ? recipes.filter((r) => !without.includes(r.id)) : recipes
  // Asked each time, unless they are in the binder already.
  const [along, setAlong] = useState(() => linked.some((r) => inBinder.includes(r)))
  const missing = reached(picked, book)
  const chosen = along ? [...picked, ...missing] : picked
  const ids = new Set(chosen.map((r) => r.id))
  const waiting = book.ingredients.filter((line) => ids.has(line.recipeId) && line.status === 'flagged').length

  // A PDF without some of the sheets in the binder is something else, such as a
  // gift booklet, so it never replaces what is known about the binder.
  const isBinder = look.binding === 'binder' && Boolean(onMade) && (!binder?.now || inBinder.every((id) => ids.has(id)))
  const part = (list) => list.filter((row) => ids.has(row.recipeId))
  const pages = { recipes: chosen, ingredients: part(book.ingredients), steps: part(book.steps), notes: part(book.notes) }
  const options = { ...look, style, units, title, date: new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) }
  const made = useRef() // what this PDF holds
  const left = choosing ? recipes.filter((r) => without.includes(r.id) && !chosen.includes(r)).map((r) => r.title) : []
  async function make() {
    keepLook(look, !wear)
    if ((await maker.make(pages, options)) && isBinder) made.current = onMade([...ids], { ...look, style, units })
  }

  const page = kinds.reduce((sum, kind, i) => sum + (look.notes.includes(kind) ? 2 ** i : 0), 0)
  return (
    <>
      <h1>Print this book</h1>
      {id === all.id && <p class="narrow">Every recipe from all your books, as one book. A recipe that is in two books prints once.</p>}
      <div class="make">
        <div class="form">
          <label class="field">
            Title
            <input type="text" {...field('title')} />
          </label>
          <div class="field">
            Recipes
            <Choice
              label="Recipes"
              options={{ all: `All ${recipes.length}`, some: 'Choose' }}
              value={choosing ? 'some' : 'all'}
              onChange={(v) => (setChoosing(v === 'some'), leaveOut([]))}
            />
            {choosing && (
              <Choice
                many
                label="Which recipes"
                options={Object.fromEntries(recipes.map((r) => [r.id, r.title]))}
                value={picked.map((r) => r.id)}
                onChange={(on) => leaveOut(recipes.map((r) => r.id).filter((id) => !on.includes(id)))}
              />
            )}
            {missing.length > 0 && (
              <label class="tick">
                <input type="checkbox" checked={along} onChange={() => (setAlong(!along), again())} />
                <span>
                  Also print {missing.length > 3 ? `${missing.length} recipes` : missing.map((r) => r.title).join(', ')}
                  <small>{missing.length === 1 ? 'A recipe here links to it.' : 'Recipes here link to them.'}</small>
                </span>
              </label>
            )}
          </div>
          <div class="field">
            It will live in
            <Choice
              label="It will live in"
              options={{ binder: 'A binder', bound: 'A bound book' }}
              value={look.binding}
              onChange={(binding) => change({ binding })}
            />
            <small>
              {look.binding === 'binder'
                ? 'No page numbers, so you can swap or add a page later. Print on one side.'
                : 'Page numbers run through the whole book.'}
            </small>
          </div>
          <details class="more">
            <summary>
              More choices<small>{inWords(look, style.name ?? readyStyles[style])}</small>
            </summary>
            <div class="form">
              <label class="field">
                Line under the title
                <input type="text" placeholder="Recipes from our family" {...field('subtitle')} />
              </label>
              <div class="field">
                Type style
                <Choice
                  label="Type style"
                  options={{ ...readyStyles, ...Object.fromEntries(styles.map((s) => [s.id, s.name])) }}
                  value={style.id ?? style}
                  onChange={(id) => change({ style: id, ...(!readyStyles[id] && { units: styleOf(id, styles).units }) })}
                />
                {onStyle && (
                  <div class="row">
                    {mine.includes(style) && (
                      <button class="btn" onClick={() => onStyle(style.id)}>
                        Change this style
                      </button>
                    )}
                    <button class="btn" onClick={() => onStyle('')}>
                      Make your own
                    </button>
                  </div>
                )}
              </div>
              <div class="field">
                Paper
                <Choice label="Paper" options={papers} value={look.paper} onChange={(paper) => change({ paper })} />
              </div>
              <UnitChoice
                kinds={['food', 'drink'].filter((kind) => recipes.some((r) => isDrink(r) === (kind === 'drink')))}
                units={units}
                onChange={(units) => change({ units })}
              />
              <div class="field">
                Chapter pages
                <Choice
                  label="Chapter pages"
                  options={{ none: 'None', name: 'Name only', list: 'Name and recipes' }}
                  value={look.sections}
                  onChange={(sections) => change({ sections })}
                />
                <small>{aboutSections(look)}</small>
              </div>
              <div class="field">
                Notes to print
                <Choice many label="Notes to print" options={noteNames} value={look.notes} onChange={(notes) => change({ notes })} />
              </div>
              <div class="field">
                Lines to write on
                <Choice
                  label="Lines to write on"
                  options={{ none: 'None', room: 'Where there is room' }}
                  value={look.lines ? 'room' : 'none'}
                  onChange={(v) => change({ lines: v === 'room' })}
                />
                <small>Up to eight lines under a recipe, for notes in pen. A recipe that fills its page gets none.</small>
              </div>
              {isBinder && !binder?.now && !binder?.made && chosen.length > 0 && maker.state.step !== 'ready' && (
                <div class="field">
                  <small>Already printed these in this style, and nothing changed since?</small>
                  <div class="row">
                    <button class="btn" onClick={() => (keepLook(look), onHave([...ids], { ...look, style, units }))}>
                      My binder is up to date
                    </button>
                  </div>
                </div>
              )}
            </div>
          </details>
          <div class="field">
            <FirstTime maker={maker} />
            <Waiting lines={waiting} />
          </div>
        </div>
        {chosen.length > 0 && (
          <OwnPages have={maker.have} onHave={maker.onHave} book={pages} options={options}>
            {!style.id && (
              <div
                class="page"
                role="img"
                aria-label="A sample page in this style"
                style={{
                  aspectRatio: look.paper === 'a4' ? '210 / 297' : '8.5 / 11',
                  backgroundImage: `url(${pictures[`./previews/${style}-${look.paper}-${look.binding}.webp`]})`,
                  backgroundPosition: `0 ${(page / 7) * 100}%`,
                }}
              />
            )}
          </OwnPages>
        )}
      </div>
      <div class="bar field" role="status">
        {left.length > 0 && chosen.length > 0 && (
          <small>
            {left.length > 3 ? `${left.length} recipes are` : `${left.join(', ')} ${left.length === 1 ? 'is' : 'are'}`} left out.
            {look.binding === 'binder' && binder?.now && !isBinder && ' So this is not your whole binder, and is not noted as printed.'}
          </small>
        )}
        {maker.state.step === 'ready' ? (
          <>
            <p>
              <strong>Your book is ready.</strong>
            </p>
            <div class="row">
              <a class="btn go" href={maker.state.url} download={fileName(title)}>
                Download PDF
              </a>
              {isBinder && <Filed onFiled={() => onFiled(made.current)} />}
            </div>
            {isBinder && <small>Tap the second button once it is printed. After that, you can print only what changes.</small>}
          </>
        ) : (
          <MakeButton maker={maker} disabled={!chosen.length} onClick={make}>
            {!chosen.length && <small>Choose at least one recipe.</small>}
          </MakeButton>
        )}
      </div>
    </>
  )
}
