// Purpose: holds the recipes while the app is open, and shows the right screen.
//
// Rules and pitfalls:
// - The address after # is the screen: "#recipe/banana-bread".
// - Change the screen only after a save has worked. When it fails, whatever the
//   user typed must still be there.
// - Two tabs may be open. A draft is saved onto the latest records, keeping the
//   notes and picks made in the other tab.
// - What is being typed is kept in localStorage until it is saved, because
//   phones close pages in the background.
import { useEffect, useRef, useState } from 'preact/hooks'
import { addPicks, noChoices, pickFor, reweigh } from '../engine/check.js'
import { freeId, makeRecipe, reviseRecipe, settleNotes, typedText } from '../engine/recipe.js'
import { makeCopy, mergeCopy, readCopy, rename } from './backup.js'
import { Checker } from './checker.jsx'
import { Form } from './form.jsx'
import { Recipe } from './recipe.jsx'
import { Recipes } from './recipes.jsx'
import { changedRecord, load, newRecord, onOtherTab, save, wholeBook } from './store.js'

// One slot for each recipe being typed, so they never replace each other.
const typing = {
  read(slot) {
    try {
      return JSON.parse(localStorage.getItem(`typing ${slot}`))
    } catch {
      return null
    }
  },
  write(slot, value) {
    try {
      if (value) localStorage.setItem(`typing ${slot}`, JSON.stringify(value))
      else localStorage.removeItem(`typing ${slot}`)
    } catch {}
  },
}
const slotOf = (key) => key ?? 'new'

const place = () => {
  const [screen, id = ''] = location.hash.slice(1).split('/')
  try {
    return { screen: screen || 'recipes', id: decodeURIComponent(id) }
  } catch {
    return { screen: 'recipes', id: '' }
  }
}
export const linkTo = (screen, id) => `#${screen}${id ? `/${encodeURIComponent(id)}` : ''}`
const go = (screen, id) => {
  location.hash = linkTo(screen, id)
}
const idOf = (record) => record.book.recipes[0].id
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

// Lines in other recipes that were waiting for a match the user has now picked.
function fillIn(records, choices) {
  let lines = 0
  const changed = []
  for (const record of records) {
    const { measures } = record.book.recipes[0]
    let some = false
    const ingredients = record.book.ingredients.map((line) => {
      if (line.status !== 'flagged' || !pickFor(line, choices)) return line
      const next = reweigh(line, { measures, choices })
      if (next.status !== 'weighed') return line
      some = true
      lines++
      return next
    })
    // Not dated as a change: it must not win over an edit made elsewhere.
    if (some) changed.push({ ...record, book: { ...record.book, ingredients } })
  }
  return { changed, lines }
}

export function App() {
  const [data, setData] = useState(null)
  const [at, setAt] = useState(place)
  const [draft, setDraft] = useState(null) // { key, book, choices, from } being checked
  const [toast, setToast] = useState(null) // { text, undo }
  const [trouble, setTrouble] = useState('')
  const main = useRef()
  const { records = [], choices = noChoices } = data ?? {}
  const record = records.find((r) => idOf(r) === at.id)

  const refresh = () =>
    load().then(
      (loaded) => (setData(loaded), setTrouble('')),
      () => setTrouble('This browser does not let the site keep recipes. Private windows often block it. Try a normal window.'),
    )
  useEffect(() => {
    refresh()
    return onOtherTab(refresh)
  }, [])
  useEffect(() => {
    const move = () => {
      setAt(place())
      scrollTo(0, 0)
      main.current?.focus({ preventScroll: true })
    }
    addEventListener('hashchange', move)
    return () => removeEventListener('hashchange', move)
  }, [])
  // The checker was reloaded: go back to the typed text, which is still there.
  useEffect(() => {
    if (!data || draft || at.screen !== 'check' || at.id) return
    const last = typing.read('last')
    const of = records.find((r) => r.key === last)
    if (last && typing.read(last)) of ? go('edit', idOf(of)) : go('add')
  }, [data, draft, at])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), toast.undo ? 10000 : 5000)
    return () => clearTimeout(timer)
  }, [toast])

  /** Saves, then shows. Returns whether it worked. */
  async function keep(changes, said, undo) {
    try {
      await save(changes)
      setData(await load())
      setTrouble('')
      setToast(said ? { text: said, undo } : null)
      return true
    } catch {
      setTrouble('This could not be saved. The device may be full. Your text is still here, so try again.')
      return false
    }
  }

  // `from` is what the draft started as, to see later what was changed in it.
  const draftOf = (r) => ({ key: r.key, book: r.book, choices, from: { book: r.book, choices } })

  function next(typed) {
    const key = at.screen === 'edit' ? record.key : null
    // Back from the checker: what was corrected there still counts.
    const base = draft && draft.key === key ? draft : key ? draftOf(record) : { key, choices, from: { choices } }
    const book = base.book ? reviseRecipe(base.book, typed, base) : makeRecipe(typed, { taken: records.map(idOf), choices })
    setDraft({ ...base, book })
    go('check')
  }
  async function saveChecked({ key, book, choices: picked, from }) {
    const old = records.find((r) => r.key === key)
    // Notes are never changed in a draft, so the saved ones count.
    const notes = settleNotes(old ? old.book.notes : book.notes, book)
    let saved = old ? changedRecord(old, { ...book, notes }) : { ...newRecord({ ...book, notes }), ...(key && { key }) }
    // Another tab may have taken the name meanwhile.
    const others = records.filter((r) => r.key !== key)
    saved = rename(saved, freeId(idOf(saved), others.map(idOf)))
    const all = addPicks(choices, from.choices, picked)
    const { changed, lines } = picked === from.choices ? { changed: [], lines: 0 } : fillIn(others, all)
    const moved = old ? notes.filter((n, i) => n.on !== old.book.notes[i].on).length : 0
    const text = ({ notes: _, ...rest }) => JSON.stringify(rest)
    const replaced = old && text(old.book) !== text(from.book)
    const said = ['Saved on this device.', replaced && 'This replaced a change made in another tab.', lines > 0 && `${plural(lines, 'line', 'lines')} in other recipes got a weight too.`, moved > 0 && `${plural(moved, 'note', 'notes')} moved to the end, because the line is gone.`]
    if (!(await keep({ records: [saved, ...changed], choices: all }, said.filter(Boolean).join(' '), replaced ? () => keep({ records: [old] }, 'The other change is back.') : undefined))) return
    typing.write(slotOf(key), null)
    setDraft(null)
    go('recipe', idOf(saved))
  }
  async function remove(gone) {
    const back = () => keep({ records: [gone] }, 'Put back.')
    if (!(await keep({ gone: [gone.key] }, `Deleted “${gone.book.recipes[0].title}”.`, back))) return
    typing.write(gone.key, null)
    setDraft(null)
    go('recipes')
  }
  async function openCopy(file) {
    try {
      const { count, ...changes } = mergeCopy(readCopy(await file.text()), { records, choices })
      const before = records.filter((r) => changes.records.some((c) => c.key === r.key))
      const added = changes.records.filter((c) => !records.some((r) => r.key === c.key)).map((c) => c.key)
      const said = [count.added && `${count.added} added`, count.updated && `${count.updated} updated`, count.kept && `${count.kept} left alone because yours is newer`, count.unread && `${count.unread} could not be read`].filter(Boolean)
      await keep(changes, said.length ? `Copy opened: ${said.join(', ')}.` : 'Copy opened. You already had everything in it.', said.length ? () => keep({ records: before, gone: added, choices }, 'Undone.') : undefined)
    } catch (error) {
      setTrouble(error.message)
    }
  }
  function saveCopy() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([makeCopy({ records, choices })], { type: 'application/json' }))
    const now = new Date()
    link.download = `cooktobook-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60000)
  }

  function screen() {
    if (!data) return null
    if (at.screen === 'add' || (at.screen === 'edit' && record)) {
      const key = record && at.screen === 'edit' ? record.key : null
      return (
        <Form
          key={key ?? 'new'}
          start={typing.read(slotOf(key)) ?? (draft?.key === key ? typedText(draft.book) : key ? typedText(record.book) : undefined)}
          categories={[...new Set(records.map((r) => r.book.recipes[0].category).filter(Boolean))]}
          onType={(text) => (typing.write(slotOf(key), text), typing.write('last', slotOf(key)))}
          onNext={next}
          onCancel={() => (typing.write(slotOf(key), null), setDraft(null), go(key ? 'recipe' : 'recipes', at.id))}
          onDelete={key ? () => remove(record) : undefined}
        />
      )
    }
    if (at.screen === 'check' && !at.id && draft) return <Checker key="draft" draft={draft} onChange={setDraft} onSave={saveChecked} back={draft.key ? linkTo('edit', draft.book.recipes[0].id) : '#add'} />
    if (at.screen === 'check' && record) {
      const own = draft?.key === record.key ? draft : draftOf(record)
      return <Checker key={record.key} draft={own} onChange={setDraft} onSave={saveChecked} back={linkTo('recipe', at.id)} onBack={() => setDraft(null)} />
    }
    if (at.screen === 'recipe' && record) {
      const slot = `note ${record.key}`
      return <Recipe key={record.key} book={record.book} start={typing.read(slot)} onType={(note) => typing.write(slot, note)} onNotes={(notes, said) => keep({ records: [changedRecord(record, { ...record.book, notes })] }, said, said && (() => keep({ records: [record] })))} />
    }
    return <Recipes book={wholeBook(records)} onSaveCopy={saveCopy} onOpenCopy={openCopy} />
  }

  return (
    <>
      <header>
        <a class="brand" href="#recipes">CookToBook</a>
      </header>
      <main ref={main} tabIndex={-1}>
        {screen()}
      </main>
      <div class="toast" role="status">
        {trouble && <p class="trouble" role="alert">{trouble} <button onClick={() => setTrouble('')}>Close</button></p>}
        {toast && !trouble && (
          <p>
            {toast.text} {toast.undo && <button onClick={toast.undo}>Undo</button>}
          </p>
        )}
      </div>
    </>
  )
}
