// Notes: lines.jsx.md
import { useEffect, useRef, useState } from 'preact/hooks'
import { byName, withFractions } from '../book/pages.js'
import { addOwn, pick, reweigh, withoutSalts } from '../engine/check.js'
import { inOrder, rulesOf, typedText, withSwaps } from '../engine/recipe.js'
import { suggestSwaps } from '../engine/swaps.js'
import { linkTo } from './place.js'
import { amountOf, Line, Reading, Underlined } from './checker.jsx'
import { Choice } from './choice.jsx'
import { Facts, Kind, Short } from './form.jsx'
import { blankNote, blankSwap, choicesFor, isBlank, isShort, openLine, readLine, readSwap } from './line-edit.js'
import { Heading, kinds, NoteText } from './recipe.jsx'

const Pen = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
  </svg>
)
const shownAmount = (line, rules) => (['weighed', 'poured'].includes(line.status) ? amountOf(line, rules) : '')
const keyOf = ({ list, id }) => `${list} ${id ?? 'new'}`
const tall = (text, least) =>
  Math.max(
    least,
    text.split('\n').reduce((n, line) => n + Math.ceil((line.length + 1) / 34), 0),
  )

// `known` are the choices to read what is typed with. They also hold every match in
// this recipe, so they cannot tell what the user picked. `choices` can.
function Swap({ swap, book, rules, known, choices, others, onPick, onOwn, change, line }) {
  const ideas = line && !swap.was && !swap.make && !swap.text.trim() ? suggestSwaps(line, rules) : []
  const write = (text) => change({ text, rows: readSwap(book, text, swap.rows, known) })
  const linkOf = (key) => {
    const to = others.find((r) => r.key === key)
    return to && { title: to.title, link: to.key }
  }
  const put = (next) => ({ rows: swap.rows.map((row) => (row.id === next.id ? next : row)) })
  return (
    <div class="field">
      Use instead
      {ideas.length > 0 && (
        <div class="ideas" role="group" aria-label="Suggested swaps">
          <small>Suggested, tap to use</small>
          {ideas.map(({ parts, source, tip }) => (
            <button key={parts} type="button" class="btn" onClick={() => write(parts.join('\n'))}>
              <span>
                {parts.join(', ')}
                {tip && ` (${tip})`} <small>{source}</small>
              </span>
            </button>
          ))}
        </div>
      )}
      {(!swap.make || swap.text) && (
        <>
          <small>One ingredient per line, with its amount.</small>
          <textarea rows={tall(swap.text, 1)} aria-label="Use instead" value={swap.text} onInput={(e) => write(e.target.value)} />
        </>
      )}
      {swap.rows?.length > 0 && (
        <ul class="lines">
          {swap.rows.map((row) => (
            <Line
              key={row.id}
              line={{ ...row, swap: undefined }}
              rules={rules}
              choices={choices}
              onLine={(next, brand) => change({ ...put({ ...next, swap: row.swap }) }, { said: brand && next.original })}
              onPick={(l, name) => onPick(l, name, (next) => put({ ...next, swap: row.swap }))}
              onOwn={(l, grams) => onOwn(l, grams, (next) => put({ ...next, swap: row.swap }))}
            />
          ))}
        </ul>
      )}
      {(swap.make || (!swap.text && others.length > 0)) && (
        <label class="field">
          Or make it with a recipe
          <select
            value={swap.make ? (swap.make.link ?? 'gone') : ''}
            onChange={(e) => change({ make: e.target.value === 'gone' ? { title: swap.make.title } : linkOf(e.target.value) })}
          >
            <option value="">None</option>
            {swap.make && !swap.make.link && <option value="gone">{swap.make.title} (not in your recipes)</option>}
            {[...others]
              .sort((a, b) => byName(a.title, b.title))
              .map(({ key, title }) => (
                <option key={key} value={key}>
                  {title}
                </option>
              ))}
          </select>
        </label>
      )}
      <button type="button" class="btn plain start" onClick={() => change({ text: '', rows: undefined, make: undefined, gone: true })}>
        Remove swap
      </button>
    </div>
  )
}

function Note({ note, whole, change }) {
  return (
    <div class="field">
      Note
      <Choice label="Kind of note" options={kinds} value={note.kind} onChange={(kind) => change({ kind })} />
      <textarea rows={tall(note.text, 2)} aria-label="Note" value={note.text} onInput={(e) => change({ text: e.target.value })} />
      <div class="row">
        {whole && (
          <Choice
            label="Where it goes"
            options={{ top: 'At the top', end: 'At the end' }}
            value={note.on ?? 'end'}
            onChange={(on) => change({ on: on === 'top' ? on : null, moved: true })}
          />
        )}
        <button type="button" class="btn plain" onClick={() => change({ text: '', gone: true })}>
          Remove note
        </button>
      </div>
    </div>
  )
}

// `missing` says that someone tried to go on without the words that it needs.
function Panel({ form, setForm, missing, saving, book, choices, others, categories, onSave, onCancel, onRemove }) {
  const { list, text = '', swaps = [], notes = [] } = form
  const [recipe] = book.recipes
  const rules = rulesOf(recipe)
  const self = useRef()
  const reading = useRef()
  const change = (parts) => setForm({ ...form, touched: true, rules: form.rules ?? rules, ...parts })
  const isLine = list === 'ingredients' || list === 'steps'
  const saved = list === 'ingredients' ? withSwaps(book.ingredients).find(({ line }) => line.id === form.id)?.line : undefined
  const known = choicesFor(book, form, choices)
  const row = list === 'ingredients' ? readLine(book, text, form.row ?? saved, known) : undefined
  const met = useRef(false)
  useEffect(() => {
    // It opens while the line before is saved, and the browser gives no focus to what is inert.
    if (saving || met.current) return
    met.current = true
    const at = self.current
    // A question is answered with a tap, so do not bring up the keyboard for it.
    const to = row?.status === 'flagged' ? at : (at.querySelector('textarea, input[type=text]') ?? at)
    to.focus({ preventScroll: true })
    at.scrollIntoView?.({ block: 'nearest' })
  }, [saving])
  const learn = (brand) => brand && { branded: [...(form.branded ?? []), brand] }
  // A match for one line counts for the same ingredient everywhere, once it is saved.
  const picked = (next, line, put) => {
    const chosen = { choices: withoutSalts(next), salts: next.salts, before: form.before ?? choices }
    change({ ...chosen, ...put(reweigh(line, { ...rules, choices: choicesFor(book, chosen, choices) })) })
  }
  const from = { ...(form.choices ?? choices), salts: known.salts }
  const onPick = (line, name, put) => picked(pick(from, line, name), line, put)
  const onOwn = (line, grams, put) => picked(addOwn(from, line, grams), line, put)
  const here = (next) => ({ row: next, said: true })
  const changeOne = (name, all, i) => (parts) => ({ [name]: all.with(i, { ...all[i], ...parts, touched: true }) })
  const short = isShort(form)
  const info = list === 'info' && { kind: 'food', ...typedText(book), ...form.info }
  const field = (name) => ({ name, value: info[name], onInput: (e) => change({ info: { ...form.info, [name]: e.target.value } }) })
  const words = { ingredients: 'Ingredient', steps: 'Step', heading: 'Heading' }[list]
  return (
    <form
      ref={self}
      tabIndex={-1}
      inert={saving}
      aria-label={`Change ${info ? 'the title and the facts' : list === 'whole' ? 'the notes' : text || `a new ${words.toLowerCase()}`}`}
      class="panel"
      onSubmit={(e) => (e.preventDefault(), short || onSave())}
      noValidate
    >
      {info && (
        <>
          <Short field={field} name="title" label="Title" />
          {short && <small class="wrong">Give the recipe a title.</small>}
          <Short field={field} name="intro" label="A line about it" />
          <Kind {...{ text: info, field }} />
          <Facts {...{ field, categories }} />
        </>
      )}
      {words && (
        <label class="field">
          {words}
          <textarea
            rows={tall(text, list === 'steps' ? 3 : 1)}
            value={text}
            onInput={(e) => change({ text: e.target.value, said: true, row: undefined })}
            onKeyDown={(e) =>
              list !== 'steps' && e.key === 'Enter' && !e.shiftKey && !e.isComposing && (e.preventDefault(), short || onSave())
            }
          />
          {missing && short && (
            <small class="wrong" role="alert">
              Write the {words.toLowerCase()} here first, or tap Cancel.
            </small>
          )}
        </label>
      )}
      {row && (
        <Reading
          key={row.original}
          self={reading}
          line={row}
          rules={rules}
          choices={from}
          onLine={(next, brand) => change({ ...here(next), ...learn(brand && next.original) })}
          onPick={(l, name) => onPick(l, name, here)}
          onOwn={(l, grams) => onOwn(l, grams, here)}
        />
      )}
      {swaps.map((swap, i) => {
        const put = changeOne('swaps', swaps, i)
        return (
          !swap.gone && (
            <Swap
              key={swap.key}
              {...{ swap, book, rules, known, others }}
              choices={from}
              line={row}
              change={(parts, { said } = {}) => change({ ...put(parts), ...learn(said) })}
              onPick={(l, name, next) => onPick(l, name, (r) => put(next(r)))}
              onOwn={(l, grams, next) => onOwn(l, grams, (r) => put(next(r)))}
            />
          )
        )
      })}
      {notes.map(
        (note, i) =>
          !note.gone && (
            <Note key={note.id} note={note} whole={list === 'whole'} change={(parts) => change(changeOne('notes', notes, i)(parts))} />
          ),
      )}
      {(isLine || list === 'whole') && (
        <div class="row">
          {list === 'ingredients' && (
            <button type="button" class="btn" onClick={() => setForm({ ...form, swaps: [...swaps, blankSwap()] })}>
              Add a swap
            </button>
          )}
          <button
            type="button"
            class="btn"
            onClick={() => setForm({ ...form, notes: [...notes, blankNote(list === 'whole' ? form.id : null)] })}
          >
            Add a note
          </button>
        </div>
      )}
      <div class="row end">
        <button class="btn go" disabled={short}>
          Save
        </button>
        <button type="button" class="btn plain" onClick={onCancel}>
          Cancel
        </button>
        {isLine && form.id && (
          <button type="button" class="btn plain" onClick={onRemove}>
            Remove {list === 'steps' ? 'step' : 'line'}
          </button>
        )}
      </div>
    </form>
  )
}

// `onSave` returns the saved recipe and `onRemove` whether it worked; nothing when it failed. `start` is what was being typed.
export function Lines({ book, choices, others, categories, start, onType, onSave, onRemove, onText }) {
  const [recipe] = book.recipes
  const { notes } = book
  const rules = rulesOf(recipe)
  const [form, show] = useState(start)
  const [missing, setMissing] = useState(false)
  const setForm = (next) => (show(next), onType(next), setMissing(false))
  const [saving, setSaving] = useState(false)
  // What waited here from before is now typed in this tab.
  useEffect(() => void (start && onType(start)), [])
  const main = useRef()
  const busy = useRef(false)
  // Two taps at once, or typing on while it is saved, must not save a new line twice.
  const once = async (work) => {
    if (busy.current) return false
    busy.current = true
    setSaving(true)
    try {
      return await work()
    } finally {
      busy.current = false
      setSaving(false)
    }
  }
  /** Saves what is open, if it was changed, and then opens another line, if one is given. */
  const move = (...next) =>
    once(async () => {
      let now = book
      if (form && !isBlank(form)) {
        if (isShort(form)) return (setMissing(true), false)
        now = await onSave(form)
        if (!now) return false
      }
      // A heading without lines is gone once it got its first one.
      const [list, id] = next
      const isThere =
        !['ingredients', 'steps', 'heading'].includes(list) || !id || now[list === 'steps' ? list : 'ingredients'].some((r) => r.id === id)
      setForm(list && isThere ? openLine(now, list, id) : null)
      if (!next.length && form) back(form)
      return true
    })
  // The panel is about to go away; keep the keyboard where it was.
  const back = (form) => setTimeout(() => main.current?.querySelector(`[data-line="${keyOf(form)}"]`)?.focus({ preventScroll: true }))
  const cancel = () => (setForm(null), back(form))
  const isOpen = (list, id) => form && form.list === list && form.id === id
  const panel = () => (
    <Panel
      key={keyOf(form)}
      {...{ form, setForm, missing, saving, book, choices, others, categories }}
      onSave={() => move()}
      onCancel={cancel}
      onRemove={() => once(async () => (await onRemove(form)) && (setForm(null), back({ list: form.list })))}
    />
  )
  const row = (list, id, children, name) =>
    isOpen(list, id) ? (
      panel()
    ) : (
      <button class="tap" data-line={keyOf({ list, id })} aria-label={name} onClick={() => move(list, id)}>
        <span>{children}</span>
        <Pen />
      </button>
    )
  const add = (list, name) =>
    isOpen(list, undefined) ? (
      panel()
    ) : (
      <button class="add" data-line={keyOf({ list })} onClick={() => move(list)}>
        + {name}
      </button>
    )
  const under = (on) =>
    notes
      .filter((n) => n.on === on)
      .map((n) => (
        <span key={n.id} class={`under note ${n.kind}`}>
          <NoteText note={n} />
        </span>
      ))
  const lines = withSwaps(book.ingredients)
  const isGone =
    form && ['ingredients', 'steps'].includes(form.list) && form.id && ![...book.ingredients, ...book.steps].some((r) => r.id === form.id)
  const top = notes.some((n) => n.on === 'top') || isOpen('whole', 'top')
  return (
    <div class="editing" ref={main}>
      {isOpen('info', undefined) ? (
        panel()
      ) : (
        <div class="title over">
          <Heading recipe={recipe} />
          {row('info', undefined, '', 'Change the title and the facts')}
        </div>
      )}
      <p class="soft">Tap anything to change it.</p>
      {isGone && (
        <div>
          <p class="wrong">This line was removed in the meantime. Save it to add it again.</p>
          {panel()}
        </div>
      )}
      {top && row('whole', 'top', under('top'))}
      <div class="two">
        <section>
          <h2>Ingredients</h2>
          <ul>
            {lines.map(({ line, swaps }, i) => (
              <li key={line.id}>
                {line.section && line.section !== lines[i - 1]?.line.section && row('heading', line.id, <h3>{line.section}</h3>)}
                {row(
                  'ingredients',
                  line.id,
                  <>
                    <Underlined {...line} beside={shownAmount(line, rules)} />
                    {[line, ...swaps.flat()].some((r) => r.status === 'flagged') && (
                      <>
                        {' '}
                        <b class="flag">Which weight?</b>
                      </>
                    )}
                    {swaps.map((swap) => (
                      <span key={swap[0].id} class="under">
                        <b>{swap[0].swap === 'make' ? 'make it:' : 'or'}</b>{' '}
                        {swap.map((r, n) => (
                          <span key={r.id}>
                            {n > 0 && ' + '}
                            <Underlined {...r} swap={undefined} beside={shownAmount(r, rules)} />
                          </span>
                        ))}
                      </span>
                    ))}
                    {under(line.id)}
                  </>,
                )}
              </li>
            ))}
          </ul>
          {add('ingredients', 'Add an ingredient')}
        </section>
        <section>
          <h2>Method</h2>
          <ol>
            {inOrder(book.steps).map((step) => (
              <li key={step.id}>
                {row(
                  'steps',
                  step.id,
                  <>
                    {withFractions(step.text)}
                    {under(step.id)}
                  </>,
                )}
              </li>
            ))}
          </ol>
          {add('steps', 'Add a step')}
          <div class="whole">
            <h2>Notes</h2>
            {row('whole', null, notes.some((n) => n.on === null) ? under(null) : 'Add a note about the whole recipe')}
          </div>
        </section>
      </div>
      <div class="bar row">
        <button class="btn go" onClick={async () => (await move()) && (location.hash = linkTo('recipe', recipe.id))}>
          Done
        </button>
        <button class="btn plain" onClick={async () => (await move()) && onText()}>
          Edit as text
        </button>
      </div>
    </div>
  )
}
