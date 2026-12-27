// Notes: recipe.jsx.md
import { Fragment } from 'preact'
import { useLayoutEffect, useState } from 'preact/hooks'
import { batchBaking, batchLine, batchName, batchNote, batchStep, batchYield, withFractions, wordsOf } from '../book/pages.js'
import { from as opens, to as closes } from '../engine/metric.js'
import { parseLine } from '../engine/parse-line.js'
import { inOrder, isDrink, withSwaps } from '../engine/recipe.js'
import { linkTo } from './place.js'
import { remembered, styleOf } from './book.jsx'
import { Choice } from './choice.jsx'
import { cookingAt, useAwake, whereWas } from './cooking.js'
import { fileName, FirstTime, MakeButton, useMaker } from './maker.jsx'
import { keepUnits, myUnits, UnitChoice } from './units.jsx'

// The x keeps them in this order: an object puts plain numbers first.
const sizes = { 'x0.5': '½×', x1: 'As written', 'x1.5': '1½×', x2: '2×', x3: '3×', other: 'Other' }
function readSize(text) {
  if (!/^[\d\s.,/½⅓⅔¼¾]+$/.test(text)) return null
  const n = parseLine(`${text.trim().replace(',', '.')} x`).quantity
  return n >= 0.1 && n <= 20 ? n : null
}
export const kinds = { story: 'Story', tip: 'Tip', warning: 'Warning' }
// What was worked out, such as °C, is bold (see engine/metric.js).
const Words = ({ text }) =>
  text.split(new RegExp(`[${opens}${closes}]`)).map((part, i) =>
    i % 2 ? (
      <strong key={i} class="worked">
        {part}
      </strong>
    ) : (
      part
    ),
  )
const Amounts = ({ line }) => (
  <>
    <Words text={line.before} />
    {line.grams && (
      <strong>
        {line.alone && /^$|\($/.test(line.before) ? '' : ' '}
        {line.grams}
      </strong>
    )}
    <Words text={line.after} />
  </>
)
export const NoteText = ({ note: { kind, text } }) => (
  <>
    {kind !== 'story' && (
      <>
        <strong>{kinds[kind]}</strong>{' '}
      </>
    )}
    <Words text={withFractions(text)} />
  </>
)
const Baking = ({ baking: { title, text, rows } }) => (
  <div class="bake">
    <h3>{title}</h3>
    {rows ? (
      <dl>
        {rows.map(([name, said]) => (
          <Fragment key={name}>
            <dt>{name}</dt>
            <dd>
              <Words text={said} />
            </dd>
          </Fragment>
        ))}
      </dl>
    ) : (
      <p>{text}</p>
    )}
  </div>
)
/** The title and the facts, for `batch` times the recipe. */
export const Heading = ({ recipe, batch = 1, measured = (text) => text }) => (
  <>
    {recipe.category && <p class="soft">{recipe.category}</p>}
    <h1>{recipe.title}</h1>
    {recipe.intro && (
      <p>
        <Words text={measured(recipe.intro)} />
      </p>
    )}
    <p class="facts soft">
      {[
        ['Makes', batchYield(recipe.yield, batch)],
        ['Prep', recipe.prepTime],
        ['Cook', recipe.cookTime],
        ['From', recipe.source],
      ].map(
        ([name, value]) =>
          value && (
            <span key={name}>
              <strong>{name}</strong> {name === 'From' ? value : <Words text={measured(value)} />}
            </span>
          ),
      )}
    </p>
  </>
)

// Give it a `key` that holds everything the page depends on, so that an outdated
// PDF is never offered. `children` are the other buttons of the recipe.
function Print({ book, batch, disabled, look, binder, styles, wears, units, children }) {
  const maker = useMaker()
  const name = batch === 1 ? '' : batchName(batch).toLowerCase()
  const make = () => {
    const { style, paper, notes, lines } = remembered(look, binder, { wears, styles })
    return maker.make(book, { style: styleOf(style, styles), paper, notes, lines, units, binding: 'binder', batch })
  }
  return (
    <div class="field">
      <div class="row">
        <div class="field" role="status">
          {maker.state.step === 'ready' ? (
            <>
              <p>
                <strong>Your page is ready to print.</strong>
              </p>
              <a class="btn go" href={maker.state.url} download={fileName(`${book.recipes[0].title} ${name}`)}>
                Download PDF
              </a>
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
// place of its buttons. `cooking` shows it in large text, with lines to cross off.
export function Recipe({ book, cooking = false, from = [], look, binder, styles, wears, books, inBooks, onBooks, others = [], children }) {
  const {
    recipes: [recipe],
    notes,
  } = book
  const trail = [recipe.id, ...from]
  const [was] = useState(() => cooking && whereWas(recipe.id))
  const [size, setSize] = useState(was?.size ?? 'x1')
  const [typedSize, setTypedSize] = useState(was?.typedSize ?? '')
  const [done, setDone] = useState(was?.done ?? [])
  const awake = useAwake(cooking)
  // Also on leaving, so that the next time never starts with old lines crossed off.
  useLayoutEffect(() => setDone(whereWas(recipe.id)?.done ?? []), [cooking])
  const keepPlace = (next) => (setDone(next), cookingAt(recipe.id, { size, typedSize, done: next }))
  const own = readSize(typedSize)
  const batch = size === 'other' ? (own ?? 1) : Number(size.slice(1))
  const [units, setUnits] = useState(myUnits)
  const { measured, words, inLine, inStep } = wordsOf(recipe, [...book.ingredients, ...book.steps, ...notes], units)
  const inBatch = (line) => ({ ...inLine(batchLine(line, batch, { units, measures: recipe.measures })), original: line.original })
  const lines = withSwaps(book.ingredients).map(({ line, swaps }) => ({ ...inBatch(line), swaps }))
  const waiting = book.ingredients.filter((i) => i.status === 'flagged').length

  const notesOn = (on) =>
    notes
      .filter((n) => n.on === on)
      .map((n) => (
        <p key={n.id} class={`note ${n.kind}`}>
          <NoteText note={{ ...n, text: words(n.text) }} />
        </p>
      ))
  const swapsOn = ({ swaps }) =>
    swaps.map((swap) => {
      const [first] = swap
      if (first.swap === 'make') {
        const to = !children && others.find((r) => r.key === first.link)
        return (
          <p key={first.id} class="made">
            <span>
              <b>make it:</b>{' '}
              {to ? <a href={linkTo('recipe', to.id, trail.slice(trail.indexOf(to.id) + 1))}>{to.title}</a> : first.original}
            </span>
          </p>
        )
      }
      const shown = swap.map(inBatch)
      return (
        <Fragment key={first.id}>
          <p class="swap">
            <b>or</b>{' '}
            {shown.map((line, i) => (
              <Fragment key={line.id}>
                {i > 0 && ' + '}
                <Amounts line={line} />
              </Fragment>
            ))}
          </p>
          {shown.map(
            (line) =>
              line.flag && (
                <p key={line.id} class="flag check">
                  {line.flag}
                </p>
              ),
          )}
        </Fragment>
      )
    })
  // While cooking, a tap on a line crosses it off. Not a component: a new one at every tap would lose the focus.
  const isDone = (id) => cooking && done.includes(id)
  const crossable = (id, words) =>
    cooking ? (
      <button class="cross" aria-pressed={isDone(id)} onClick={() => keepPlace(isDone(id) ? done.filter((d) => d !== id) : [...done, id])}>
        {words}
      </button>
    ) : (
      words
    )
  const heading = (rows, i) =>
    rows[i].section &&
    rows[i].section !== rows[i - 1]?.section && (
      <li class="heading">
        <h3>{rows[i].section}</h3>
      </li>
    )
  const steps = inOrder(book.steps)
  const baking = batchBaking(recipe, steps, book.ingredients, batch, measured)
  return (
    <>
      <div class="title">
        {cooking ? <h1>{recipe.title}</h1> : <Heading recipe={recipe} batch={batch} measured={measured} />}
        {cooking && <p class="soft">Tap a line when it is done.{awake && ' The screen stays on.'}</p>}
      </div>
      {cooking
        ? null
        : (children ?? (
            <Print
              key={JSON.stringify([batch, book, look, units])}
              book={book}
              look={look}
              binder={binder}
              styles={styles}
              wears={wears}
              units={units}
              batch={batch}
              disabled={size === 'other' && own === null}
            >
              {(lines.length > 0 || steps.length > 0) && !(size === 'other' && own === null) && (
                <a
                  class="btn"
                  href={linkTo('cook', recipe.id, from)}
                  onClick={() => cookingAt(recipe.id, { size, typedSize, done: whereWas(recipe.id)?.done ?? [] })}
                >
                  {isDrink(recipe) ? 'Mix' : 'Cook'}
                </a>
              )}
              <a class="btn" href={linkTo('lines', recipe.id)}>
                Edit{' '}
                {waiting > 0 && (
                  <span class="flag" title={`${waiting} without a weight`}>
                    {waiting}
                  </span>
                )}
              </a>
              <a class="btn" href={linkTo('share', recipe.id)}>
                Share
              </a>
            </Print>
          ))}
      {notesOn('top')}
      <div class={`two ${cooking ? 'big' : ''}`}>
        <section>
          <h2>Ingredients{batch !== 1 && `: ${batchName(batch).toLowerCase()}`}</h2>
          <ul>
            {lines.map((line, i) => (
              <>
                {heading(lines, i)}
                <li key={line.id}>
                  {crossable(
                    line.id,
                    <p class="said-line">
                      <Amounts line={line} />
                    </p>,
                  )}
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
            {steps
              .map((step) => ({ ...step, ...inStep(batchStep(step.text, recipe, book.ingredients, batch)) }))
              .map((step) => (
                <li key={step.id}>
                  {crossable(
                    step.id,
                    <p>
                      <Words text={step.text} />
                    </p>,
                  )}
                  {step.flag && (
                    <p class="flag check">
                      <Words text={step.flag} />
                    </p>
                  )}
                  {notesOn(step.id)}
                  {baking?.on === step.id && <Baking baking={baking} />}
                </li>
              ))}
          </ol>
          {notes.some((n) => n.on === null) && (
            <div class="whole">
              <h2>Notes</h2>
              {notesOn(null)}
            </div>
          )}
        </section>
      </div>
      {!cooking && (
        <>
          <section class="batch">
            <div class="field">
              Batch size
              <div class="row">
                <Choice label="Batch size" options={sizes} value={size} onChange={setSize} />
                {size === 'other' && (
                  <input
                    type="text"
                    class="times"
                    inputMode="decimal"
                    aria-label="How many times the recipe"
                    placeholder="1.25"
                    value={typedSize}
                    onInput={(e) => setTypedSize(e.target.value)}
                  />
                )}
              </div>
            </div>
            {size === 'other' && own === null && (
              <p class={typedSize.trim() ? 'wrong' : 'soft'}>Type a number from 0.1 to 20, such as 1.25 or 1 1/4.</p>
            )}
            {batch !== 1 && (
              <p class="soft">
                The ingredients above are now for this batch{children ? '. ' : ', and so is the print. '}
                {batchNote} {!children && 'Your saved recipe stays the same.'}
              </p>
            )}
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
      )}
    </>
  )
}
