// Notes: bring.jsx.md
import { useEffect, useRef, useState } from 'preact/hooks'
import { doubts, isOn, kinds, oddity, titleOf } from '../engine/sort-text.js'
import { canTap, fractions, withFraction } from '../engine/photo-text.js'
import { marksAfter, pieces, withoutNumbers } from '../engine/unsure.js'
import { recall } from './remember.js'
import { counted } from './select.jsx'
import { downloadLeft, timeLeft, usual } from './time-left.js'

const OpenFile = ({ onFile }) => (
  <label class="btn">
    Open a Word file
    <input
      type="file"
      accept=".docx,.txt,.md,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
      onChange={(e) => (e.target.files[0] && onFile(e.target.files[0]), (e.target.value = ''))}
    />
  </label>
)

// A phone offers the camera too. Resetting the value lets the same file be picked again.
const UsePhoto = ({ onPhoto, children }) => (
  <label class="btn">
    {children}
    <input type="file" accept="image/*" onChange={(e) => (e.target.files[0] && onPhoto(e.target.files[0]), (e.target.value = ''))} />
  </label>
)

/** `waiting` is how many recipes were brought in before and not added yet. */
export const BringBox = ({ empty, waiting, onDelete, onFile, onPhoto }) =>
  (empty || waiting > 0) && (
    <div class="bring">
      <p>
        <strong>{waiting ? `${counted(waiting)} waiting to be added.` : 'Have it written down already?'}</strong>{' '}
        {!waiting && <small>One recipe or a whole collection. Photos: printed pages and screenshots.</small>}
      </p>
      {waiting > 0 && (
        <div class="row">
          <a class="btn" href="#found">
            Go on with {waiting === 1 ? 'it' : 'them'}
          </a>
          <button type="button" class="btn plain" onClick={onDelete}>
            Delete {waiting === 1 ? 'it' : 'them'}
          </button>
        </div>
      )}
      {empty && (
        <div class="row">
          <a class="btn" href="#paste">
            Paste text
          </a>
          <OpenFile onFile={onFile} />
          <UsePhoto onPhoto={onPhoto}>Use a photo</UsePhoto>
        </div>
      )}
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
          <a class="btn plain" href="#add">
            Cancel
          </a>
        </div>
      </form>
    </>
  )
}

const nameOf = (recipe) => titleOf(recipe) || recipe.lines[0].text
const count = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`

let looked = -1 // which one was opened, to come back to it

export function Found({ recipes, have, onChange, onAdd, onDelete }) {
  const list = useRef()
  useEffect(() => {
    list.current.querySelector(`#look-${looked}`)?.scrollIntoView?.({ block: 'center' })
    looked = -1
  }, [])
  const odd = recipes.map((r) => oddity(r, have))
  const on = recipes.filter((r) => isOn(r, have))
  const strange = odd.filter(Boolean).length
  const groups = []
  recipes.forEach((r, i) =>
    groups.at(-1)?.chapter === r.chapter ? groups.at(-1).rows.push(i) : groups.push({ chapter: r.chapter, rows: [i] }),
  )
  return (
    <>
      <div class="title">
        <h1>{counted(recipes.length)} found</h1>
        <p class="narrow">
          Nothing is saved yet.
          {strange > 0 && (
            <strong>
              {' '}
              {strange} {strange === 1 ? 'is' : 'are'} worth a look before you add them.
            </strong>
          )}
        </p>
      </div>
      <div ref={list}>
        {groups.map(({ chapter, rows }, g) => (
          <section class="group" key={g}>
            <h2>{chapter || 'No chapter'}</h2>
            <ul class="found">
              {rows.map((i) => (
                <li key={i}>
                  <input
                    type="checkbox"
                    id={`on-${i}`}
                    checked={isOn(recipes[i], have)}
                    onChange={() => onChange(recipes.with(i, { ...recipes[i], on: !isOn(recipes[i], have) }))}
                  />
                  <label for={`on-${i}`}>
                    <b>{nameOf(recipes[i])}</b>
                    <small class={odd[i] && 'odd'}>
                      {odd[i] || count(recipes[i].lines.filter((l) => l.kind === 'ingredient').length, 'ingredient')}
                    </small>
                  </label>
                  <a
                    class="btn"
                    id={`look-${i}`}
                    href={`#found/${i + 1}`}
                    aria-label={`Look at ${nameOf(recipes[i])}`}
                    onClick={() => ((looked = i), onChange(recipes))}
                  >
                    Look
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div class="bar row">
        <button class="btn go" disabled={!on.length || on.some(doubts)} onClick={() => onAdd(recipes)}>
          Add {counted(on.length)}
        </button>
        <button class="btn plain" onClick={onDelete}>
          Delete them
        </button>
      </div>
    </>
  )
}

/** Holding it shows the photo as it was taken until it is let go. A short tap switches. */
export function AsTaken({ on, onChange }) {
  const held = useRef(null) // when it was pressed, and what was shown then
  const letGo = (tapped) => {
    if (!held.current) return
    const { at, was } = held.current
    held.current = null
    onChange(tapped && Date.now() - at < 400 ? !was : was)
  }
  const press = (e) => {
    if (e.button) return
    held.current = { at: Date.now(), was: on }
    onChange(true)
    // So that letting go counts wherever the finger is by then.
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  return (
    <button
      type="button"
      class="btn taken"
      aria-pressed={on}
      title="Hold or tap"
      onPointerDown={press}
      onPointerUp={() => letGo(true)}
      onPointerCancel={() => letGo(false)}
      onClick={(e) => e.detail === 0 && onChange(!on)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
        <path d="M3 8h4l2-3h6l2 3h4v11H3z" />
        <circle cx="12" cy="13" r="3.5" />
      </svg>
      Photo as taken
    </button>
  )
}

// A tap shows it at full size, which small print on a phone needs.
function Strip({ line, plain }) {
  const [large, setLarge] = useState(false)
  return (
    <button
      class={`strip${large ? ' large' : ''}`}
      aria-expanded={large}
      title={large ? 'Make smaller' : 'Make larger'}
      onClick={() => setLarge(!large)}
    >
      <img src={(plain && line.plain) || line.strip} alt="This line in your photo" />
    </button>
  )
}

// A field can't have marks in it, and in some browsers it can't grow with its
// text. So the same text lies behind it, with marks, and gives it its height.
function Typed({ line, onType }) {
  const parts = pieces(line.text, line.marks)
  const unsure = parts.filter((part) => part.marked).map((part) => part.text)
  return (
    <div class="typed">
      <div aria-hidden="true">
        {parts.map(({ text, marked }, i) => (marked ? <mark key={i}>{text}</mark> : text))}
        {'\u200b'}
      </div>
      <textarea
        rows={1}
        value={line.text}
        aria-label={unsure.length ? `What was read, unsure of ${unsure.join(', ')}` : 'What was read'}
        onInput={(e) => onType(e.target.value.replace(/\s*\n\s*/g, ' '))}
      />
    </div>
  )
}

const Kind = ({ line, onChange }) => (
  <select value={line.kind} aria-label={`What is “${line.text}”?`} onChange={(e) => onChange(e.target.value)}>
    {Object.entries(kinds).map(([kind, name]) => (
      <option key={kind} value={kind}>
        {name}
      </option>
    ))}
  </select>
)

/** Shown while a photo is read. */
/** `step` is what readPhoto() said last, `since` is when that part began. */
export function Reading({ photo, step = {}, since, onCancel }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(clock)
  }, [])
  const gone = since ? Math.max(0, now - since) / 1000 : 0
  const getting = step.share !== undefined
  const whole = usual(recall('photo times'))
  const left = getting ? downloadLeft(step.share, gone) : since && whole ? whole - gone : null
  const share = getting ? step.share : left > 0 ? gone / whole : undefined
  const [address, setAddress] = useState()
  useEffect(() => {
    const made = URL.createObjectURL(photo)
    setAddress(made)
    return () => URL.revokeObjectURL(made)
  }, [photo])
  return (
    <>
      <h1>Reading your photo</h1>
      <div class="reading">
        {address && <img src={address} alt="Your photo" />}
        <progress max="1" value={share} aria-label="Reading" />
        {getting && (
          <p>
            Getting the reader, {step.mb} MB, only this once: {Math.floor(step.share * 100)}%
          </p>
        )}
        <p>
          {left !== null && (getting || left > 0)
            ? timeLeft(left)
            : getting
              ? 'Working out how long this takes…'
              : left !== null
                ? 'Taking a little longer than usual…'
                : 'Usually 5 to 20 seconds on a computer. A phone may take longer.'}
        </p>
        <p class="soft">Your photo stays on this device.</p>
        <div class="row">
          <button class="btn" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </>
  )
}

/** `plain` shows the photo as it was taken. */
export function SortLines({ recipe, plain, only, first, onChange, onNext, onDelete, onPhoto }) {
  const { lines } = recipe
  const titles = lines.filter((l) => l.kind === 'title').length
  const patch = (i, change) => onChange(lines.with(i, { ...lines[i], ...change }))
  const type = (i, text, more) => patch(i, { text, marks: marksAfter(lines[i].text, text, lines[i].marks), ...more })
  const tap = (i, line, sign) => {
    const now = withFraction(line.text, sign)
    patch(i, { ...now, tapped: true, marks: withoutNumbers(now.text, marksAfter(line.text, now.text, line.marks), true) })
  }
  const all = lines.map((line, i) => ({ line, i }))
  const doubted = all.filter(({ line }) => 'ask' in line && ['ingredient', 'step'].includes(line.kind))
  // Every line from a photo stands beside its strip, so that it can be compared.
  const rest = all.filter((one) => one.line.strip && !doubted.includes(one))
  const parts = [
    ['Ingredients read without trouble', rest.filter(({ line }) => line.kind === 'ingredient')],
    ['The rest of the recipe', rest.filter(({ line }) => !['ingredient', 'skip'].includes(line.kind))],
    ['Left out', rest.filter(({ line }) => line.kind === 'skip')],
  ]
  const unsure = lines.some((line) => pieces(line.text, line.marks).some((part) => part.marked))
  const left = doubts(recipe)
  const hint =
    titles > 1
      ? 'A second title makes a second recipe.'
      : titles === 0 && (first ? 'Choose which line is the title.' : 'Without a title, these lines join the recipe above.')
  return (
    <>
      <div class="title">
        <h1>{only ? 'Is this right?' : nameOf(recipe)}</h1>
        {doubted.length > 0 && (
          <p class="narrow" role="status">
            {left ? (
              <>
                <strong>{left === 1 ? '1 amount needs' : `${left} amounts need`} your eyes.</strong> Tap what the photo shows.
              </>
            ) : (
              'All amounts are answered. Look over the rest.'
            )}
          </p>
        )}
        <p class="narrow">
          Each line has been sorted. Change any that is wrong. {rest.length > 0 && 'Tap a piece of the photo to make it larger. '}
          {unsure && (
            <>
              The reader was unsure of the <mark>marked</mark> words, but others can be wrong too.{' '}
            </>
          )}
          <strong role="status">{hint}</strong>
        </p>
      </div>
      {doubted.length > 0 && (
        <ul class="asks">
          {doubted.map(({ line, i }) => (
            <li key={i} class={line.ask ? '' : 'done'}>
              <Strip line={line} plain={plain} />
              <div class="choices" role="group" aria-label="Which fraction does the photo show?">
                {canTap(line.text) &&
                  fractions.map((sign) => (
                    <label key={sign}>
                      <input
                        type="radio"
                        name={`fraction-${i}`}
                        checked={'tapped' in line && line.text.includes(sign)}
                        onChange={() => tap(i, line, sign)}
                      />
                      <span>{sign}</span>
                    </label>
                  ))}
                {line.ask && (
                  <button
                    class="btn"
                    onClick={() => patch(i, { ask: false, marks: withoutNumbers(line.text, line.marks) })}
                    aria-label={`“${line.text}” is right`}
                  >
                    It is right
                  </button>
                )}
              </div>
              <Typed line={line} onType={(text) => type(i, text, { ask: false })} />
              <Kind line={line} onChange={(kind) => patch(i, { kind })} />
            </li>
          ))}
        </ul>
      )}
      {parts.map(
        ([name, some]) =>
          some.length > 0 && (
            <section key={name}>
              <h2>{name}</h2>
              <ul class="lined">
                {some.map(({ line, i }) => (
                  <li key={i} class={line.text.length > 100 ? 'long' : ''}>
                    <Strip line={line} plain={plain} />
                    <div class="row">
                      <Typed line={line} onType={(text) => type(i, text)} />
                      <Kind line={line} onChange={(kind) => patch(i, { kind })} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ),
      )}
      <ul class="tagged">
        {all
          .filter(({ line }) => !line.strip)
          .map(({ line, i }) => (
            <li key={i}>
              <Kind line={line} onChange={(kind) => patch(i, { kind })} />
              <span class={line.kind}>{line.text}</span>
            </li>
          ))}
      </ul>
      {onPhoto && (
        <div class="row">
          <UsePhoto onPhoto={onPhoto}>Add another photo of this recipe</UsePhoto>
        </div>
      )}
      <div class="bar row">
        <button class="btn go" disabled={left > 0} onClick={onNext}>
          {only ? (titles > 1 ? 'Next' : 'Next: check the weights') : 'Done'}
        </button>
        {onDelete && (
          <button class="btn plain" onClick={onDelete}>
            Delete it
          </button>
        )}
      </div>
    </>
  )
}
