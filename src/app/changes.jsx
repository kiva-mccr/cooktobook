// Notes: changes.jsx.md
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { linkTo } from './place.js'
import { binderChanges } from './binder.js'
import { titleOf } from './books.js'
import { linkedFrom, linkedStraight } from './links.js'
import { FirstTime, MakeButton, useMaker, Waiting } from './maker.jsx'
import { wholeBook } from './store.js'
import { same } from '../engine/same.js'

const chapterName = (name) => name || 'your binder'
const listed = (names) => names.filter(Boolean).join(', ')

/** The buttons for the last PDF that was made, until the user answers. */
export function Filed({ onFiled, onForget }) {
  return (
    <div class="row">
      <button class="btn" onClick={onFiled}>
        They’re in my binder
      </button>
      {onForget && (
        <button class="btn plain" onClick={onForget}>
          No, forget that PDF
        </button>
      )}
    </div>
  )
}

/** One line above the recipes: how far the binder is behind. */
export function BinderLine({ binder, records, onFiled, onForget }) {
  // Compares every sheet, so not again at each letter typed in the search box.
  const changes = useMemo(() => binder?.now && !binder.made && binderChanges(binder.now, records), [binder, records])
  if (binder?.made) {
    return (
      <div class="binder row split">
        <p>
          <strong>Are the sheets from your last binder PDF in the binder?</strong>
        </p>
        <Filed onFiled={onFiled} onForget={onForget} />
      </div>
    )
  }
  if (!changes) return null
  const { print, out, contents, sections, measuring } = changes
  const behind = print.length + out.length
  const link = (text) => (
    <a class="btn" href={linkTo('changes')}>
      {text}
    </a>
  )
  return (
    <div class="binder row split">
      {behind > 0 ? (
        <>
          <p>
            <strong>{behind === 1 ? '1 recipe has' : `${behind} recipes have`} changed since you last printed your binder.</strong>
          </p>
          {link('Print the changes')}
        </>
      ) : contents.length || sections.length || measuring ? (
        <>
          <p>
            <strong>Your binder needs new contents sheets.</strong>
          </p>
          {link('Print them')}
        </>
      ) : binder.now.indexes ? (
        <p>Your binder is up to date.</p>
      ) : (
        <>
          <p>Your binder is up to date, except its indexes.</p>
          {link('Print the indexes')}
        </>
      )}
    </div>
  )
}

const Sign = ({ d }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
    <path d={d} />
  </svg>
)
const Item = ({ name, children, take }) => (
  <li>
    <div class="item">
      <Sign d={take ? 'M4 10h12' : 'm4 10 4 4 8-9'} />
      <b>{name}</b>
      <small>{children}</small>
    </div>
  </li>
)
const Tick = ({ name, children, ...input }) => (
  <li>
    <label class="item">
      <input type="checkbox" aria-label={name} {...input} />
      <b>{name}</b>
      <small>{children}</small>
    </label>
  </li>
)

function where({ was, chapter, title, follows }) {
  const place = `Goes in ${chapterName(chapter)}, ${follows ? `after ${follows}` : 'first'}.`
  if (!was) return `New. ${place}`
  if (was.chapter === chapter && was.title === title) return `Changed. Swap it for the old sheet in ${chapterName(chapter)}.`
  return `Changed. Take “${was.title}” out of ${chapterName(was.chapter)}. ${place}`
}

/** `own` are the recipes that belong in the binder, and `linked` those of other books that they lead to. */
export function Changes({ own, linked = [], binder, onMade, onFiled }) {
  const { now } = binder
  const [along, setAlong] = useState([]) // the keys of the linked recipes to print too
  // Without one that was only reached by way of a recipe no longer ticked.
  const records = useMemo(
    () => [...own, ...linkedFrom(own, [...own, ...linked.filter((r) => along.includes(r.key))])],
    [own, linked, along],
  )
  const [off, setOff] = useState([])
  const changes = binderChanges(now, records)
  const nothingElse =
    !changes.print.length && !changes.out.length && !changes.contents.length && !changes.sections.length && !changes.measuring
  const [indexes, setIndexes] = useState(nothingElse && !now.indexes)
  const maker = useMaker()
  // A recipe changed in another tab: the finished PDF is out of date.
  const seen = useRef(records)
  useEffect(() => {
    if (seen.current !== records && !same(seen.current, records)) maker.again()
    seen.current = records
  }, [records])

  const { print, out, contents, contentsOut, sections, sectionsOut, measuring, next, only } = binderChanges(now, records, { off, indexes })
  const chosen = print.filter((item) => item.on)
  const waiting = wholeBook(records.filter((r) => chosen.some((item) => item.key === r.key))).ingredients.filter(
    (line) => line.status === 'flagged',
  ).length
  const something = chosen.length > 0 || contents.length > 0 || sections.length > 0 || measuring || only.index.length > 0
  const ready = maker.state.step === 'ready'
  // What this PDF holds. Another tab may have made a different one since.
  const made = useRef()
  async function make() {
    if (!(await maker.make(wholeBook(records), { ...now.look, binding: 'binder', only }))) return
    made.current = next
    onMade(next)
  }
  const offers = linkedStraight(records, linked)
  const isOffer = (key) => offers.some(({ record }) => record.key === key)
  const bring = (key) => (setAlong(along.includes(key) ? along.filter((k) => k !== key) : [...along, key]), maker.again())
  const flip = (key) => (setOff(off.includes(key) ? off.filter((k) => k !== key) : [...off, key]), maker.again())

  return (
    <>
      <div class="title">
        <h1>Print the changes</h1>
        <p class="soft narrow">Only the sheets your binder needs, in the style and paper it was printed in. Print on one side.</p>
      </div>
      {(print.length > 0 || offers.length > 0) && (
        <section class="todo">
          <h2>Recipes to print</h2>
          <ul>
            {print
              .filter((item) => !isOffer(item.key))
              .map((item) => (
                <Tick key={item.key} name={item.title} checked={item.on} onChange={() => flip(item.key)}>
                  {where(item)}
                </Tick>
              ))}
            {offers.map(({ record, from }) => {
              const item = print.find((p) => p.key === record.key)
              return (
                <Tick key={record.key} name={titleOf(record)} checked={Boolean(item)} onChange={() => bring(record.key)}>
                  {item ? where(item) : `Not in this book, but ${from} links to it.`}
                </Tick>
              )
            })}
          </ul>
        </section>
      )}
      {out.length > 0 && (
        <section class="todo">
          <h2>To take out</h2>
          <ul>
            {out.map((item) => (
              <Item key={item.key} take name={item.title}>
                No longer in this book. Take its sheet out of {chapterName(item.chapter)}.
              </Item>
            ))}
          </ul>
        </section>
      )}
      <section class="todo">
        <h2>Contents and indexes</h2>
        <ul>
          {contents.length > 0 && now.look.sections === 'list' && (
            <Item name="Contents">Goes in front of the first chapter, in place of the old contents if there are any.</Item>
          )}
          {contents.length > 0 && now.look.sections !== 'list' && (
            <Item name={contents.length === 1 ? 'Contents, 1 chapter' : `Contents, ${contents.length} chapters`}>
              {listed(contents) && `${listed(contents)}. `}
              {now.contents
                ? 'Swap for the old sheet, if there is one.'
                : 'Each chapter now has its own contents sheet. Take the old contents pages out.'}
            </Item>
          )}
          {contentsOut.map((name) => (
            <Item key={name} take name={name ? `Contents: ${name}` : 'Contents'}>
              This list is no longer needed. Take it out.
            </Item>
          ))}
          {sections.length > 0 && (
            <Item name={sections.length === 1 ? 'Chapter page' : `${sections.length} chapter pages`}>
              {listed(sections)}.{' '}
              {now.look.sections === 'list'
                ? 'Goes in front of its chapter, in place of the old sheet if there is one.'
                : 'New. Goes in front of its chapter.'}
            </Item>
          )}
          {sectionsOut.map((name) => (
            <Item key={`page ${name}`} take name={`Chapter page: ${name}`}>
              This chapter is no longer in the binder. Take it out.
            </Item>
          ))}
          {measuring && <Item name="How to measure">Swap for the old sheet.</Item>}
          {Object.keys(next.sheets).length > 0 && (
            <Tick name="Both indexes" checked={indexes} onChange={() => (setIndexes(!indexes), maker.again())}>
              {now.indexes && nothingElse ? 'They are up to date.' : 'They go out of date with most changes. Print them now and then.'}
            </Tick>
          )}
        </ul>
      </section>
      <div class="field" role="status">
        {ready ? (
          <>
            <p>
              <strong>{maker.state.sheets === 1 ? '1 sheet is ready.' : `${maker.state.sheets ?? 'Your'} sheets are ready.`}</strong>
            </p>
            <div class="row">
              <a class="btn go" href={maker.state.url} download="binder-changes.pdf">
                Download PDF
              </a>
              <Filed onFiled={() => onFiled(made.current)} />
            </div>
            <small>Tap the second button once the sheets are printed and in place. Until then, this list stays as it is.</small>
          </>
        ) : something ? (
          <MakeButton maker={maker} onClick={make}>
            <FirstTime maker={maker} />
            <Waiting lines={waiting} />
          </MakeButton>
        ) : out.length > 0 ? (
          <div class="row">
            <button class="btn go" onClick={() => onFiled(next)}>
              I’ve taken {out.length === 1 ? 'it' : 'them'} out
            </button>
          </div>
        ) : (
          <p>Nothing to print.</p>
        )}
      </div>
    </>
  )
}
