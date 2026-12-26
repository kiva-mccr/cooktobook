// Purpose: shows how each ingredient line was read, and lets the user correct it.
//
// Rules and pitfalls:
// - Nothing is saved until "Save recipe", picked matches included.
// - Each kind of part has its own colour and its own icon, or its own kind of
//   underline, so the marks never rely on colour alone.
// - Lines that need an answer come first and stay there once answered, so that
//   nothing jumps away under a finger. The others are folded, unless there is no
//   question. A folded line never needs an answer.
// - Reading also stands inside the form of lines.jsx, so it has no form of its own,
//   and its buttons say that they do not submit.
import { Fragment } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { addOwn, canMatch, leaveOut, ownMark, partNames, pick, pickFor, reweigh, search, setPart, suggest, withoutSalts, withSalts } from '../engine/check.js'
import { formatMl, formatOz, isMetricPour, toMl } from '../engine/pour.js'
import { inOrder, rulesOf } from '../engine/recipe.js'
import { entryName, formatGrams, weigh } from '../engine/weigh.js'
import { withFractions } from '../book/pages.js'
import table from '../engine/weights.json'

const icons = {
  quantity: 'M7 3 5 15M13 3l-2 12M3 7h13M2 11h13',
  unit: 'M3 5h10l-1 10H4zM13 7h2.5v4H12.6',
  brand: 'M9.5 2.5H15v5.5L8 15.5 2.5 10zM12 5.7v.1',
  ingredient: 'M4 14C4 8 8 4 14 4c0 6-4 10-10 10zM4 14l5-5',
  preparation: 'M3 15 13 4.5c1.6-1.6 3.2 0 2 1.6L9 13zM3 15l3.2-.8',
}
const Icon = ({ part }) =>
  icons[part] ? (
    <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={icons[part]} />
    </svg>
  ) : null

const reasons = {
  counted: 'Counted, so no weight',
  'no amount': 'No amount, so nothing to weigh',
  'too vague to weigh': 'Too vague to weigh',
  'left as written': 'Left without a weight',
  heading: 'A heading',
  spoon: 'In a drink, spoons stay as you typed them',
  'which salt?': 'Which salt in this recipe? They weigh very differently.',
  'inexact measure': 'Not an exact measure, so we did not weigh it.',
  'each or in total': 'Is that amount for each one, or for all together?',
  'two amounts': 'There are two amounts in this line.',
  'two readings of the number': 'The number can be read two ways.',
  'number left over': 'There is a number we could not place.',
  'a choice of ingredients': 'This line offers a choice of ingredients.',
  'more than one ingredient': 'There is more than one ingredient here.',
  'no ingredient found': 'We could not find the ingredient.',
  'ounces or fluid ounces?': 'Ounces or fluid ounces? We cannot tell.',
  "which country's measure?": 'This measure differs from country to country.',
}
const amounts = { 0.25: '¼ ', 0.5: '½ ', 0.75: '¾ ', 1: '' }
const rate = ({ grams, amount, unit }) => `${grams} g per ${amounts[amount] ?? `${amount} `}${unit}`
const saltNames = { 'table salt': 'Table', 'diamond crystal kosher salt': 'Kosher, Diamond Crystal', 'morton kosher salt': 'Kosher, Morton', 'granulated sea salt': 'Sea, not flakes' }
export const amountOf = (line, rules) => {
  if (line.status === 'poured') return [line.quantity, line.quantityMax].filter((n) => n !== null).map((n) => (isMetricPour(line.unit) ? formatOz : formatMl)(toMl(n, line.unit, rules.measures))).join(' to ')
  return `${formatGrams(line.grams)}${line.gramsMax !== null ? ` to ${formatGrams(line.gramsMax)}` : ''}`
}

const Instead = ({ swap }) => swap && <span class="soft">{swap === 'and' ? '+' : 'or'} </span>

/** The line as typed, with each part underlined in its own way. `beside`, if given, comes behind the amount, as on the recipe. */
export function Underlined({ original, marks, swap, beside }) {
  let at = 0
  const name = marks.findIndex((m) => m.part === 'ingredient' || m.part === 'brand')
  const amount = marks.findLastIndex((m, i) => ['quantity', 'unit'].includes(m.part) && (name < 0 || i < name))
  const pieces = marks.map((m, i) => {
    const start = Math.max(at, m.start)
    const piece = <>{original.slice(at, start)}<u class={m.part}>{beside === undefined ? original.slice(start, m.end) : withFractions(original.slice(start, m.end))}</u>{i === amount && beside && <> <strong>{beside}</strong></>}</>
    at = Math.max(at, m.end)
    return piece
  })
  return <span><Instead swap={swap} />{pieces}{original.slice(at)}</span>
}

// The line cut into pieces to tap: marked parts, and every other word by itself.
function piecesOf({ original, marks }, split) {
  const pieces = []
  const loose = (from, to, part) => {
    for (const m of original.slice(from, to).matchAll(/[^\s,;()]+/g)) if (/[\p{L}\p{N}]/u.test(m[0])) pieces.push({ start: from + m.index, end: from + m.index + m[0].length, part })
  }
  let at = 0
  for (const m of marks) {
    loose(at, m.start, 'none')
    if (split && split.start < m.end && split.end > m.start) loose(m.start, m.end, m.part)
    else pieces.push(m)
    at = m.end
  }
  loose(at, original.length, 'none')
  return pieces.map((p, i) => ({ ...p, text: original.slice(p.start, p.end), after: original.slice(p.end, pieces[i + 1]?.start ?? original.length).trim(), before: i ? '' : original.slice(0, p.start).trim() }))
}

/** One quiet row, until it is tapped or has a question. */
export function Line({ first, ...reading }) {
  const { line, rules } = reading
  const [open, setOpen] = useState(first)
  const self = useRef()
  const flagged = line.status === 'flagged'
  useEffect(() => {
    if (flagged) setOpen(true)
  }, [flagged])
  useEffect(() => {
    if (open && !first) self.current.focus({ preventScroll: true })
  }, [open])
  if (open || flagged) return <li><Reading {...reading} self={self} /></li>
  return (
    <li class="quiet">
      <button type="button" aria-expanded="false" onClick={() => setOpen(true)}>
        <Underlined {...line} />{' '}
        {line.status === 'skipped' ? <small>{line.reason === 'counted' ? 'counted' : 'no weight'}</small> : <b>{amountOf(line, rules)}</b>}
      </button>
    </li>
  )
}

/** How a line was read, with everything to correct it. `self` is a ref to it. */
export function Reading({ line, rules, choices, onLine, onPick, onOwn, self }) {
  const [tapped, setTapped] = useState(null)
  const [split, setSplit] = useState(null)
  const [choosing, setChoosing] = useState(false)
  const [wanted, setWanted] = useState('')
  const [grams, setGrams] = useState('')
  // The pressed button is about to go away; keep the keyboard on this line.
  const stay = () => self.current.focus({ preventScroll: true })
  const pieces = piecesOf(line, split)
  const now = tapped && pieces.find((p) => p.start === tapped.start)
  const flagged = line.status === 'flagged'
  const salt = line.reason === 'which salt?'
  const brand = line.reason === 'new brand'
  const near = flagged && canMatch(line) ? suggest(line, choices) : []
  const entry = line.match && [...choices.own, ...table].find((e) => entryName(e) === line.match)
  const yes = (e) => {
    const { grams } = weigh({ ...line, kind: 'ingredient', doubts: [] }, { ...rules, extra: choices.own, pick: entryName(e) })
    return grams === null ? 'Yes' : `Yes, ${formatGrams(grams)}`
  }
  const close = () => (setChoosing(false), setWanted(''))
  const use = (e) => (stay(), onPick(line, entryName(e)), close())
  const typed = Number(grams.replace(',', '.'))
  const isWeight = typed > 0 && Number.isFinite(typed)
  const own = () => isWeight && (stay(), onOwn(line, typed), close())
  const listed = wanted.trim() ? search(wanted, choices) : suggest(line, choices)
  return (
    <div ref={self} tabIndex={-1} class={`line ${flagged ? 'need' : ''}`}>
      <div class="text">
        <Instead swap={line.swap} />
        {pieces.map((p) => (
          <span key={p.start}>
            {p.before}
            <button type="button" class={`mark ${p.part}`} aria-expanded={now === p} aria-label={`${p.text}, ${p.part === 'none' ? 'not used' : p.part}. Change`} onClick={() => (setTapped(now === p ? null : p), close())}>
              <Icon part={p.part} />
              <span>{p.text}</span>
            </button>
            {p.after}
          </span>
        ))}
      </div>
      <div class="result">
        {flagged ? (
          <>
            <p><strong>{brand && near.length ? `First time with this brand. Weigh it as plain ${entryName(near[0])}?` : reasons[line.reason] ?? `No weight for “${line.ingredient}”`}</strong></p>
            <div class="row">
              {near.slice(0, salt ? 4 : 1).map((e) => <button type="button" key={entryName(e)} class="btn" onClick={() => use(e)}>{salt ? saltNames[entryName(e)] ?? entryName(e) : brand ? yes(e) : `Use “${entryName(e)}”`}</button>)}
              {canMatch(line) && <button type="button" class="btn plain" onClick={() => (setChoosing(!choosing), setTapped(null))}>{salt ? 'Other salt' : near.length ? 'Choose another' : 'Choose a match'}</button>}
              <button type="button" class="btn plain" onClick={() => (stay(), onLine(leaveOut(line)))}>No weight</button>
            </div>
          </>
        ) : line.status === 'poured' ? (
          <>
            <b>{amountOf(line, rules)}</b>
            <p class="soft">1 oz is 30 ml, as on a jigger</p>
          </>
        ) : line.status === 'skipped' ? (
          <p class="soft">
            {reasons[line.reason] ?? line.reason}
            {line.reason === 'left as written' && <button type="button" class="btn plain small" onClick={() => (stay(), onLine(reweigh(line, { ...rules, choices })))}>Undo</button>}
          </p>
        ) : (
          <>
            <b>{amountOf(line, rules)}</b>
            <p class="soft">
              {line.status === 'weighed' && line.match ? `${line.match}${entry ? `, ${rate(entry)}` : ''}${pickFor(line, choices) === line.match && !line.match.endsWith(ownMark) ? ' (your choice)' : ''}` : 'From the weight you wrote'}
              {line.status === 'weighed' && line.match && <button type="button" class="btn plain small" onClick={() => (setChoosing(!choosing), setTapped(null))}>Change</button>}
            </p>
          </>
        )}
      </div>
      {now && (
        <div class="wide">
          <p>“{now.text}” is the</p>
          <div class="row">
            {[...partNames, 'none'].map((part) => (
              <button type="button" key={part} class={`mark ${part}`} aria-pressed={now.part === part} onClick={() => onLine(setPart(line, now.start, now.end, part, { ...rules, choices }), now.part === 'brand' || part === 'brand')}>
                <Icon part={part} />
                <span>{part === 'none' ? 'none of these' : part}</span>
              </button>
            ))}
            {!split && /\S\s+\S/.test(now.text) && <button type="button" class="btn plain" onClick={() => (stay(), setSplit(now), setTapped(null))}>Split into words</button>}
          </div>
        </div>
      )}
      {choosing && (
        <div class="wide">
          <input type="search" aria-label="Search the weight table" placeholder={`Search ${table.length} ingredients`} value={wanted} onInput={(e) => setWanted(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()} />
          <div class="picks">
            {listed.slice(0, 20).map((e) => (
              <button type="button" key={entryName(e)} class="btn" onClick={() => use(e)}>
                <span>{entryName(e)}</span>
                <span class="soft">{rate(e)}</span>
              </button>
            ))}
            {!listed.length && <p class="soft">{wanted.trim() ? 'Nothing like that in the table.' : 'Type a name to search.'}</p>}
          </div>
          <div class="row">
            <label class="own">Or 1 US cup weighs <input type="text" inputMode="decimal" value={grams} onInput={(e) => setGrams(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), own())} /> g</label>
            <button type="button" class="btn" disabled={!isWeight} onClick={own}>Use my own</button>
          </div>
        </div>
      )}
    </div>
  )
}

export function Checker({ draft, onChange, onSave }) {
  const { book } = draft
  const choices = withSalts(draft.choices, book.ingredients)
  const [recipe] = book.recipes
  const { title } = recipe
  const rules = rulesOf(recipe)
  const [saving, setSaving] = useState(false)
  // A linked recipe has nothing to weigh.
  const lines = inOrder(book.ingredients).filter((line) => line.swap !== 'make')
  const count = (...states) => lines.filter((line) => states.includes(line.status)).length
  const waiting = count('flagged')
  const [asked] = useState(() => lines.filter((line) => line.status === 'flagged').map((line) => line.id))
  const [shown, setShown] = useState(!asked.length)
  const top = lines.filter((line) => asked.includes(line.id))
  const rest = lines.filter((line) => !asked.includes(line.id))
  // Once unfolded, the lines are only hidden, or numbers typed there are lost.
  const [seen, setSeen] = useState(shown)
  const parts = partNames.filter((part) => rest.some((line) => line.marks.some((m) => m.part === part)))
  const fold = () => (setSeen(true), setShown(!shown))
  const put = (ingredients, next) => onChange({ ...draft, choices: next ? withoutSalts(next) : draft.choices, book: { ...book, ingredients } })
  // `branded` are the lines whose brand the user changed, to learn from on saving.
  const onLine = (next, brand) => onChange({ ...draft, ...(brand && { branded: [...(draft.branded ?? []), next.id] }), book: { ...book, ingredients: book.ingredients.map((line) => (line.id === next.id ? next : line)) } })
  // The same ingredient further down gets its weight too.
  const choose = (picked, next) => put(book.ingredients.map((line) => (line.id === picked.id || (line.status === 'flagged' && pickFor(line, next)) ? reweigh(line, { ...rules, choices: next }) : line)), next)
  const list = (some, first) => (
    <ul class="lines">
      {some.map((line, i) => (
        <Fragment key={line.id}>
          {line.section && line.section !== some[i - 1]?.section && <li><h3>{line.section}</h3></li>}
          <Line line={line} first={first} rules={rules} choices={choices} onLine={onLine} onPick={(l, name) => choose(l, pick(choices, l, name))} onOwn={(l, grams) => choose(l, addOwn(choices, l, grams))} />
        </Fragment>
      ))}
    </ul>
  )
  return (
    <>
      <div class="title">
        <h1>{title}</h1>
        {lines.length ? (
          <>
            <p role="status"><strong>{waiting ? `${waiting} ${waiting === 1 ? 'line needs' : 'lines need'} you.` : 'Nothing needs you.'}</strong> <span class="soft">{count('weighed', 'given')} with a weight, {rules.drink && `${count('poured')} in ounces and millilitres, `}{count('skipped')} left as written.</span></p>
            <p class="soft narrow">Tap a line if we read it wrong. Your words stay as you typed them; this only decides {rules.drink ? 'the amount' : 'the weight'} beside them.</p>
          </>
        ) : <p>No ingredients to check.</p>}
      </div>
      {top.length > 0 && list(top, true)}
      {top.length > 0 && rest.length > 0 && (
        <div class="row"><button class="btn" aria-expanded={shown} onClick={fold}>{shown ? 'Hide' : 'Show'} {rest.length === 1 ? 'the line that looks' : `the ${rest.length} lines that look`} right</button></div>
      )}
      {seen && rest.length > 0 && (
        <div hidden={!shown}>
          <p class="key soft" aria-hidden="true">{parts.map((part) => <u key={part} class={part}>{part}</u>)}</p>
          {list(rest)}
        </div>
      )}
      <div class="bar row">
        <button class="btn go" disabled={saving} onClick={async () => (setSaving(true), await onSave(draft), setSaving(false))}>Save recipe</button>
        {waiting > 0 && <span class="soft">You can save now. Those lines print without a weight.</span>}
      </div>
    </>
  )
}
