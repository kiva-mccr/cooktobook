// Purpose: holds the recipes while the app is open, and shows the right screen.
//
// Rules and pitfalls:
// - The address after # is the screen: "#recipe/banana-bread".
// - Change the screen only after a save has worked. When it fails, whatever the
//   user typed must still be there.
// - Back always goes one level up, to the page named beside the arrow. It is not
//   the browser's own back, which may lead out of the app. A recipe opened from
//   another one goes back to that: "#recipe/buttermilk/pancakes/brunch" is
//   buttermilk, opened from pancakes, opened from brunch.
// - Which book is open is not in the address. `mine` are its recipes, `records`
//   all of them: ids and names must be unique in all books.
// - Two tabs may be open. A draft is saved onto the latest records, keeping the
//   notes and picks made in the other tab.
// - What was pasted or opened is kept the same way, under "pasted" and "found",
//   until it is added. It never replaces a recipe that is being typed, or others
//   that wait. Only the same text, pasted again with changes, replaces itself.
// - Notes that came with a new recipe are not in its text. They are kept beside
//   it, and the form shows them.
// - What is being typed is kept in localStorage until it is saved, because
//   phones close pages in the background.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { addPicks, dropPicks, learnBrands, noChoices, pickFor, reweigh, withSalts } from '../engine/check.js'
import { dropLine, freeId, isDrink, makeRecipe, newId, reviseRecipe, rulesOf, settleNotes, slug, typedText } from '../engine/recipe.js'
import { sortPhoto } from '../engine/photo-text.js'
import { isOn, linesOf, regroup, sortText, titleOf as foundTitle, typedOf } from '../engine/sort-text.js'
import { addFontText, fontsAsText, keepFonts } from '../book/own-fonts.js'
import { freeName, usualStyle } from '../book/style.js'
import { makeCopy, mergeCopy, readCopy, rename } from './backup.js'
import { wholeBinder } from './binder.js'
import { all, idOf, isIn, shelfOf, titleOf, withBook } from './books.js'
import { Book, newStyle, remembered, useStyle } from './book.jsx'
import { AsTaken, BringBox, Found, Paste, Reading, SortLines } from './bring.jsx'
import { Changes } from './changes.jsx'
import { Checker } from './checker.jsx'
import { Form, isTyped } from './form.jsx'
import { applyEdit, carryOver, isBlank, isShort, rowsOf } from './line-edit.js'
import { Lines } from './lines.jsx'
import { Recipe } from './recipe.jsx'
import { ChooseRecipes, NameBook, Recipes } from './recipes.jsx'
import { otherVersion, textOf } from './merge.js'
import { FriendBook, Friends, People, ShareBook } from './friends.jsx'
import { tidy, tidyToken, tokenOf } from './friends.js'
import { findLinks, linkedFrom } from './links.js'
import { marksFor } from '../engine/unsure.js'
import { recall, remember } from './remember.js'
import { counted } from './select.jsx'
import { Share, Shared } from './share.jsx'
import { fromPlain } from './share.js'
import { changedRecord, load, newRecord, onOtherTab, save, update, wholeBook } from './store.js'
import { services } from './services.js'
import { StyleMaker } from './style.jsx'
import { Cloud, ManyGone, Places, SyncButton, useDrive } from './sync.jsx'
import { readFile, Unreadable } from './word.js'

// One slot for each recipe being typed, so they never replace each other. This
// tab's own copy comes first: another tab may be using the same slot.
function typingStore() {
  const mine = {}
  return {
    /** Only what was typed in this tab. */
    here: (slot) => mine[slot],
    read(slot) {
      return mine[slot] || recall(`typing ${slot}`)
    },
    write(slot, value) {
      mine[slot] = value
      return remember(`typing ${slot}`, value)
    },
  }
}
const slotOf = (key) => key ?? 'new'

const place = () => {
  const [screen, id = '', ...from] = location.hash.slice(1).split('/')
  try {
    return { screen: screen || 'recipes', id: decodeURIComponent(id), from: from.map(decodeURIComponent) }
  } catch {
    return { screen: 'recipes', id: '', from: [] }
  }
}
/** `from` is the recipes that Back returns to, the nearest first. */
export const linkTo = (screen, id, from = []) => `#${[screen, id, ...from].filter(Boolean).map(encodeURIComponent).join('/')}`
const go = (screen, id) => {
  location.hash = linkTo(screen, id)
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

// Lines in other recipes that were waiting for a match the user has now picked.
function fillIn(records, choices) {
  let lines = 0
  const changed = []
  for (const record of records) {
    const rules = rulesOf(record.book.recipes[0])
    let some = false
    const ingredients = record.book.ingredients.map((line) => {
      if (line.status !== 'flagged' || !pickFor(line, choices)) return line
      const next = reweigh(line, { ...rules, choices })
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
  const [typing] = useState(typingStore)
  const [found, setFoundNow] = useState(() => typing.read('found')) // recipes brought in, not added yet
  const setFound = (recipes) => {
    setFoundNow(recipes)
    if (typing.write('found', recipes)) return
    // The recipes matter more than the photo as it was taken.
    const lighter = recipes.map((r) => ({ ...r, lines: r.lines.map(({ plain, ...line }) => line) }))
    if (typing.write('found', lighter)) setFoundNow(lighter)
    else setTrouble('This is too much for the browser to remember. Add these recipes before you close the page, or they are gone.')
  }
  const [taken, setTaken] = useState(false) // the photo as it was taken, while checking its text
  useLayoutEffect(() => setTaken(false), [at])
  const main = useRef()
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem('open book')
    } catch {}
  })
  const records = useMemo(() => findLinks(data?.records ?? []), [data])
  const { choices = noChoices, books = [], styles = [], wears = {}, binders = {}, friends = {}, shares = {} } = data ?? {}
  const shelf = shelfOf(books, records)
  const here = shelf.find((b) => b.id === open) ?? shelf[0]
  const mine = records.filter((r) => isIn(r, here.id))
  const binder = binders[here.id]
  // Recipes of other books that these link to can be printed along.
  const linked = useMemo(() => linkedFrom(mine, records), [records, here.id])
  const alongIn = (pages) => linked.filter((r) => pages?.sheets[r.key])
  // What is typed on one line of a recipe, apart from the recipe's text.
  const lineSlot = (key) => `line ${key}`
  const onLines = useRef() // the recipe whose lines are being edited
  // A recipe deleted in another tab can still be saved from the form or the line open here.
  const atLines = ['lines', 'check'].includes(at.screen) && at.id
  const editing = at.screen === 'edit' && typing.read(typing.read('last'))
  const record = records.find((r) => idOf(r) === at.id) ?? (editing?.start && idOf({ book: editing.start }) === at.id ? { key: typing.read('last'), books: editing.books, book: editing.start } : undefined) ?? (atLines && onLines.current && idOf(onLines.current) === at.id && typing.here(lineSlot(onLines.current.key))?.touched ? onLines.current : undefined)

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
    setAt(place()) // It may have changed before anyone was listening.
    return () => removeEventListener('hashchange', move)
  }, [])
  // Reloaded in the checker: go back to the typed text, which is still there.
  const started = useRef(false)
  useEffect(() => {
    if (!data || started.current) return
    started.current = true
    // Not when one is removed, because of Undo.
    tidy(Object.keys(data.friends)).catch(() => {})
    if (at.screen !== 'check' || at.id) return
    const last = typing.read('last')
    const of = records.find((r) => r.key === last)
    if (last && typing.read(last)) of ? go('edit', idOf(of)) : go('add')
  }, [data])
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
  const draftOf = (r) => ({ key: r.key, books: r.books, book: r.book, choices, from: { book: r.book, choices } })

  // A book from a while ago, with its links as they are found now.
  const asNow = (book, key) => findLinks([{ key, book }, ...records.filter((r) => r.key !== key)])[0].book

  // The text in the form belongs to the recipe as it was when typing began. That
  // only matters if its text has changed since.
  function editOf(r, old) {
    const start = asNow(old, r.key)
    const text = (book) => JSON.stringify(typedText(book))
    return text(start) !== text(r.book) ? { ...draftOf(r), book: start, from: { book: start, choices } } : draftOf(r)
  }

  // The books the recipe belongs to when it is saved: for a new one, the book
  // that was open when typing began.
  const placeOf = (slot) => typing.read(slot)?.books ?? (at.screen === 'edit' ? record.books : here.id === all.id ? [] : [here.id])

  function draftFrom(typed, start) {
    const key = at.screen === 'edit' ? record.key : null
    // Back from the checker: what was corrected there still counts.
    const base = draft && draft.key === key ? draft : key ? editOf(record, start) : { key, choices, from: { choices } }
    const book = base.book ? reviseRecipe(base.book, typed, base) : makeRecipe(typed, { taken: records.map(idOf), choices })
    if (!key) book.notes = (typing.read('new')?.notes ?? []).map((text) => ({ id: newId(), recipeId: book.recipes[0].id, on: null, kind: 'story', text }))
    return { ...base, books: placeOf(slotOf(key)), book, typed: true }
  }
  const next = (typed, start) => (setDraft(draftFrom(typed, start)), go('check'))
  async function saveChecked({ key, books: into, book, choices: chosen, from, typed, branded = [] }) {
    const picked = branded.length ? learnBrands(chosen, book.ingredients.filter((line) => branded.includes(line.id))) : chosen
    const old = records.find((r) => r.key === key)
    // Notes are never changed in a draft, so the saved ones count.
    const notes = settleNotes(old ? old.book.notes : book.notes, book)
    let saved = old ? changedRecord(old, { ...book, notes }) : { ...newRecord({ ...book, notes }, into), ...(key && { key }) }
    // Another tab may have taken the name meanwhile.
    const others = records.filter((r) => r.key !== key)
    saved = rename(saved, freeId(idOf(saved), others.map(idOf)))
    const picks = addPicks(choices, from.choices, picked)
    const { changed, lines } = picked === from.choices ? { changed: [], lines: 0 } : fillIn(others, picks)
    const moved = old ? notes.filter((n, i) => n.on !== old.book.notes[i].on).length : 0
    const text = (book) => textOf({ book: { ...book, notes: [] } })
    // A link that was found meanwhile is no change to this recipe.
    const replaced = old && text(old.book) !== text(asNow(from.book, key))
    // With online storage, the change is probably from another device.
    const beside = replaced && drive.on && otherVersion(old, [...records.map(idOf), idOf(saved)])
    const place = shelf.find((b) => isIn(saved, b.id))
    const said = ['Saved on this device.', !old && !isIn(saved, here.id) && `It is in “${place.name}”.`, replaced && (beside ? 'It was changed elsewhere in the meantime, so both versions are kept.' : 'This replaced a change made in the meantime.'), lines > 0 && `${plural(lines, 'line', 'lines')} in other recipes got a weight too.`, moved > 0 && `${plural(moved, 'note', 'notes')} moved to the end, because the line is gone.`]
    if (!(await keep({ records: [saved, ...changed, ...(beside ? [beside] : [])], choices: picks }, said.filter(Boolean).join(' '), replaced && !beside ? () => keep({ records: [old] }, 'The other change is back.') : undefined))) return
    if (typed) typing.write(slotOf(key), null)
    setDraft(null)
    go('recipe', idOf(saved))
  }
  /** Puts one change into the recipe as it is saved by now. Returns the recipe, or nothing when it failed. */
  const saveLine = (record, form) =>
    inTurn(async () => {
      const slot = lineSlot(record.key)
      typing.write(slot, null)
      const latest = await load().catch(() => ({ records, choices }))
      // Deleted in another tab: what was typed is worth keeping, as in the form.
      const old = latest.records.find((r) => r.key === record.key) ?? record
      const picks = form.choices ? addPicks(latest.choices, form.before, form.choices) : latest.choices
      const known = form.branded ? learnBrands(picks, rowsOf(form).filter((row) => form.branded.includes(row.original))) : picks
      const book = applyEdit(old.book, form, known)
      if (JSON.stringify(book) === JSON.stringify(old.book)) return asNow(book, old.key)
      let saved = changedRecord(old, book)
      let others = { changed: [], lines: 0 }
      if (form.choices) {
        saved = fillIn([saved], withSalts(known, book.ingredients)).changed[0] ?? saved
        others = fillIn(latest.records.filter((r) => r.key !== record.key), known)
      }
      const before = [old, ...latest.records.filter((r) => others.changed.some((c) => c.key === r.key))]
      const said = ['Saved on this device.', others.lines > 0 && `${plural(others.lines, 'line', 'lines')} in other recipes got a weight too.`]
      // The text of the whole recipe may be half typed as well. It must not undo this.
      const whole = typing.read(slotOf(record.key))
      const undo = () =>
        inTurn(async () => {
          const now = await load().catch(() => ({ choices: known }))
          if ((await keep({ records: before, ...(known !== latest.choices && { choices: dropPicks(now.choices, latest.choices, known) }) }, 'Undone.')) && whole) typing.write(slotOf(record.key), carryOver(typing.read(slotOf(record.key)), saved.book, old.book))
        })
      const done = await keep({ records: [saved, ...others.changed], choices: known }, said.filter(Boolean).join(' '), undo)
      if (!done) {
        if (!typing.read(slot)) typing.write(slot, form)
        return undefined
      }
      setDraft((now) => (now?.key === record.key ? null : now)) // It was made from the recipe as it was.
      if (whole) typing.write(slotOf(record.key), carryOver(whole, old.book, saved.book))
      return asNow(saved.book, saved.key)
    })
  const removeLine = (record, { list, id }) =>
    inTurn(async () => {
      const latest = await load().catch(() => ({ records }))
      const old = latest.records.find((r) => r.key === record.key) ?? record
      const book = dropLine(old.book, list, id)
      const moved = book.notes.filter((n, i) => n.on !== old.book.notes[i].on).length
      const whole = typing.read(slotOf(record.key))
      const carry = (from, to) => whole && typing.write(slotOf(record.key), carryOver(typing.read(slotOf(record.key)), from, to))
      const undo = async () => (await keep({ records: [old] }, 'Put back.')) && carry(book, old.book)
      const done = await keep({ records: [changedRecord(old, book)] }, `Removed.${moved ? ` ${plural(moved, 'note', 'notes')} moved to the end.` : ''}`, undo)
      if (done) {
        setDraft((now) => (now?.key === record.key ? null : now))
        carry(old.book, book)
      }
      return done
    })
  // Left by Back with a line still open: it is saved, like when going on to
  // another line. Not on closing the page, where it waits in `typing`.
  // What cannot be saved yet waits there too, and so does what another tab types.
  useEffect(() => {
    const left = onLines.current
    onLines.current = atLines ? record : undefined
    if (!left || left.key === onLines.current?.key) return
    const form = typing.here(lineSlot(left.key))
    if (!form) return
    if (isBlank(form)) typing.write(lineSlot(left.key), null)
    else if (!isShort(form)) saveLine(left, form)
  }, [at, data])
  const titles = new Set(records.map((r) => slug(titleOf(r))))
  const have = (title) => titles.has(slug(title))
  const halfTyped = () => isTyped(typing.read('new')?.text)
  /** Sorts lines that were pasted or opened. Returns whether there were any. */
  function bring(lines, pasted) {
    const batch = pasted && newId() // Which text it came from.
    const recipes = sortText(lines).map((recipe) => (pasted ? { ...recipe, pasted: batch } : recipe))
    if (!recipes.length) return setTrouble('There is no text in it.')
    setTrouble('')
    const now = typing.read('found') ?? []
    // The field still holds what was pasted before. Unchanged, the corrections stay.
    if (pasted && now.some((r) => r.pasted) && typing.read('sorted') === pasted) return true
    const names = recipes.map((r) => slug(foundTitle(r)))
    const again = (old) => pasted && old.pasted && now.filter((r) => r.pasted === old.pasted).every((r) => foundTitle(r) && names.includes(slug(foundTitle(r))))
    beside(now.filter((r) => !again(r)), recipes, pasted ? 'paste' : 'file')
    if (pasted) typing.write('sorted', pasted)
    return true
  }
  /** Puts recipes after those that wait already. */
  function beside(waiting, [first, ...rest], by) {
    // The pasted text is forgotten when nothing waits any more, so remember that there is some.
    typing.write('found by', waiting.length && typing.read('found by') === 'paste' ? 'paste' : by)
    setFound([...waiting, waiting.length ? { ...first, apart: true } : first, ...rest])
  }
  async function bringFile(file) {
    try {
      if (!bring(await readFile(file))) return
      // Reading takes a moment. Do not pull someone away from what they do now.
      if (place().screen === 'add' && !halfTyped()) go('found')
      else setToast({ text: 'The file has been read. It is waiting under “Add a recipe”.' })
    } catch (error) {
      setTrouble(error instanceof Unreadable ? error.message : 'This file could not be opened. Try again, or copy the text and paste it.')
    }
  }
  const [photo, setPhoto] = useState(null) // { file, more, step, since } being read
  const reading = useRef() // stops it
  function stopReading() {
    reading.current?.abort()
    reading.current = null
    setPhoto(null)
  }
  /** Reads a photo, of a new recipe or `more` of the one that was found. */
  async function bringPhoto(file, more = false) {
    stopReading()
    const mine = (reading.current = new AbortController())
    const before = typing.read('found')
    setPhoto({ file, more })
    setTrouble('')
    go('photo')
    let said = ''
    let vague = false
    try {
      const { readPhoto } = await import('./photo.js')
      let step = {}
      let since
      const { lines, blurred, piecesOf } = await readPhoto(file, mine.signal, (now) => {
        if (mine.signal.aborted) return
        if (!since || 'had' in now) since = Date.now()
        step = now
        setPhoto({ file, more, step, since })
      })
      if (mine.signal.aborted) return
      // Right after a download it takes longer than it will the next time.
      if (step.had) remember('photo times', [...(recall('photo times') ?? []), (Date.now() - since) / 1000].slice(-5))
      vague = blurred
      const sorted = sortPhoto(lines, more).map(({ of, ...line }) => (of ? { ...line, ...piecesOf(of), marks: marksFor(line.text, of.flatMap((i) => lines[i].words ?? [])) } : line))
      const now = typing.read('found')
      if (!sorted.some((line) => line.kind !== 'skip')) said = 'No text was found in this photo. Try one that is sharper, or closer to the page.'
      // Reading takes a while, and this one may have been added or deleted.
      else if (more && !(now?.length === 1 && typing.read('found by') === 'photo' && foundTitle(now[0]) === foundTitle(before[0]))) said = 'The recipe this photo belongs to is not waiting here any more, so its lines were not added.'
      else if (more) setFound([{ ...now[0], lines: [...now[0].lines, ...sorted] }])
      else {
        const named = !now || sorted.some((line) => line.kind === 'title') ? sorted : [{ kind: 'title', text: 'Recipe from a photo' }, ...sorted]
        beside(now ?? [], regroup([{ lines: named }]), 'photo')
      }
    } catch (error) {
      if (mine.signal.aborted) return
      said = error instanceof Unreadable ? error.message : 'This photo could not be read. The reader may not have downloaded, or this device may not have enough memory for it. Try again, or use a computer.'
    }
    stopReading()
    if (said || vague) setTrouble(said || 'This photo was hard to read: it is small or blurred, so expect mistakes. The original, or a closer photo, works better.')
    // Do not pull someone away from what they do now. Replaced, so that Back does
    // not lead to a page for a photo that was read.
    if (place().screen === 'photo') location.replace(linkTo(typing.read('found') && (!said || more) ? 'found' : 'add'))
    else if (!said) setToast({ text: 'The photo has been read. It is waiting under “Add a recipe”.' })
  }
  function forgetFound() {
    if (typing.read('found by') === 'paste') typing.write('pasted', null)
    typing.write('sorted', null)
    setFound(null)
  }
  /** Deletes what was brought in. Undo brings it back, after what came in meanwhile. */
  const foundGone = useRef(0) // when
  function deleteFound() {
    const gone = typing.read('found')
    if (!gone) return // The second half of a double tap.
    const [pasted, by] = [typing.read('pasted'), typing.read('found by')]
    let undone = false
    const undo = () => {
      if (undone) return
      undone = true
      const now = typing.read('found')
      setToast({ text: 'Put back.' })
      beside(now ?? [], gone, by)
      if (!now && by === 'paste' && !typing.read('pasted')) typing.write('pasted', pasted)
    }
    const recipes = regroup(gone)
    forgetFound()
    setTrouble('')
    setToast({ text: `Deleted ${recipes.length === 1 ? `“${foundTitle(recipes[0]) || recipes[0].lines[0].text}”` : counted(recipes.length)}.`, undo })
    foundGone.current = Date.now()
    go('add')
    main.current?.focus({ preventScroll: true }) // The button is gone.
  }
  // One recipe goes through the same check as a typed one.
  function checkFound([recipe]) {
    if (halfTyped()) return setTrouble('There is a half-typed recipe under “Add a recipe”. Save or cancel that one first. This one waits here.')
    const { typed, notes } = typedOf(recipe)
    const books = here.id === all.id ? [] : [here.id]
    const book = typed.title && makeRecipe(typed, { taken: records.map(idOf), choices })
    typing.write('new', { text: book ? typedText(book) : typed, books, notes })
    typing.write('last', 'new')
    forgetFound()
    if (!book) return setDraft(null), go('add')
    book.notes = notes.map((text) => ({ id: newId(), recipeId: book.recipes[0].id, on: null, kind: 'story', text }))
    setDraft({ key: null, books, book, choices, from: { choices }, typed: true })
    go('check')
  }
  const adding = useRef(false)
  async function addFound(recipes) {
    if (adding.current) return
    adding.current = true
    await inTurn(async () => {
      const latest = await load().catch(() => ({ records }))
      const taken = latest.records.map(idOf)
      // Another tab may have added some of them meanwhile.
      const there = new Set(latest.records.map((r) => slug(titleOf(r))))
      const added = recipes.filter((r) => isOn(r, (title) => there.has(slug(title)))).map((recipe) => {
        const { typed, notes } = typedOf(foundTitle(recipe) ? recipe : { ...recipe, lines: recipe.lines.with(0, { ...recipe.lines[0], kind: 'title' }) })
        const book = makeRecipe(typed, { taken, choices })
        const id = book.recipes[0].id
        taken.push(id)
        return newRecord({ ...book, notes: notes.map((text) => ({ id: newId(), recipeId: id, on: null, kind: 'story', text })) }, here.id === all.id ? [] : [here.id])
      })
      const waiting = added.filter((r) => r.book.ingredients.some((l) => l.status === 'flagged')).length
      const before = [typing.read('pasted'), typing.read('found by')]
      const undo = async () => {
        if (!(await keep({ gone: added.map((r) => r.key) }, 'Taken out again. They wait under “Add a recipe”.')) || typing.read('found')) return
        typing.write('pasted', before[0])
        typing.write('found by', before[1])
        setFound(recipes)
      }
      const said = added.length ? `Added ${counted(added.length)}.${waiting ? ` ${waiting === 1 ? '1 has' : `${waiting} have`} lines to check.` : ''}` : 'You already have these. Nothing was added.'
      if (!(await keep({ records: added }, said, added.length ? undo : undefined))) return
      forgetFound()
      go('recipes')
    })
    adding.current = false
  }
  /** Saves a recipe from a friend. `read` gives it, for the ids that are in use. */
  async function addShared(read) {
    if (adding.current) return
    adding.current = true
    await inTurn(async () => {
      const latest = await load().catch(() => ({ records }))
      const book = await read(latest.records.map(idOf))
      const saved = newRecord(book, here.id === all.id ? [] : [here.id])
      if (await keep({ records: [saved] }, 'Saved on this device.', () => keep({ gone: [saved.key] }, 'Taken out again.'))) go('recipe', idOf(saved))
    })
    adding.current = false
  }
  const [greeting, setGreeting] = useState(() => recall('first friend')) // the name of the book
  const greet = (name) => (setGreeting(name), remember('first friend', name))
  const changeFriends = (change, said, undo) =>
    inTurn(async () => {
      const latest = await load().catch(() => ({ friends }))
      return keep({ friends: change(latest.friends) }, said, undo)
    })
  /** Opened from the link that a friend sent. */
  async function addFriend(token, { name }) {
    if (!friends[token]) {
      const isFirst = !Object.keys(friends).length
      if (!(await changeFriends((all) => ({ ...all, [token]: true }), `“${name}” is added to your friends.`))) return
      if (isFirst) greet(name)
    }
    // Someone may have gone on already.
    if (place().screen === 'friend') location.replace(linkTo('friends', token))
  }
  async function removeFriend(token, name = 'the book') {
    const back = () => changeFriends((all) => ({ ...all, [token]: true }), 'Put back.')
    if (!(await changeFriends(({ [token]: _, ...rest }) => rest, `Removed ${name === 'the book' ? name : `“${name}”`} from your friends.`, back))) return
    if (greeting) greet(null)
    go('friends')
  }
  const changeShare = (parts) =>
    inTurn(async () => {
      const latest = await load().catch(() => ({ shares }))
      const share = latest.shares[here.id]
      return share && keep({ shares: { ...latest.shares, [here.id]: { ...share, ...parts } } })
    })
  // A recipe that was saved again meanwhile is newer, and one with the same name
  // may have been added.
  const putBack = (gone, typed) =>
    inTurn(async () => {
      const latest = await load().catch(() => ({ records }))
      const taken = latest.records.map(idOf)
      const back = gone.filter((r) => !latest.records.some((l) => l.key === r.key)).map((r) => {
        const id = freeId(idOf(r), taken)
        taken.push(id)
        return rename(r, id)
      })
      if (!(await keep({ records: back }, 'Put back.'))) return
      for (const [key, text] of typed) if (text && !typing.read(key)) typing.write(key, text)
    })
  /** Deletes recipes from every book. Undo brings back what was saved by then. */
  // The second half of a double tap does nothing: another tab may have saved the
  // recipe again by then.
  const removing = useRef(false)
  async function remove(keys) {
    if (removing.current) return false
    removing.current = true
    const done = await inTurn(async () => {
      const latest = await load().catch(() => ({ records }))
      const gone = latest.records.filter((r) => keys.includes(r.key))
      if (!gone.length) return true
      const what = gone.length === 1 ? `“${titleOf(gone[0])}”` : counted(gone.length)
      const typed = keys.map((key) => [key, typing.read(key)])
      if (!(await keep({ gone: keys }, `Deleted ${what}.`, () => putBack(gone, typed)))) return false
      for (const key of keys) typing.write(key, null)
      setDraft((now) => (keys.includes(now?.key) ? null : now))
      go('recipes')
      main.current?.focus({ preventScroll: true }) // The button is gone.
      return true
    })
    removing.current = false
    return done
  }
  async function takeOut(keys) {
    const what = keys.length === 1 ? `“${titleOf(records.find((r) => r.key === keys[0]))}”` : counted(keys.length)
    if (!(await sortRecipes(keys.map((key) => [key, false]), here.id, `Took ${what} out of ${here.name}. Still under All recipes.`))) return false
    main.current?.focus({ preventScroll: true })
    return true
  }
  function openBook(id) {
    setOpen(id)
    try {
      localStorage.setItem('open book', id)
    } catch {}
  }
  // Changes to books are made one after the other, and to what is saved by then:
  // another tab, or a quick second tap, may have changed it.
  const line = useRef(Promise.resolve())
  function inTurn(work) {
    const done = line.current.then(work)
    line.current = done.catch(() => {}) // One failure must not stop the next.
    return done
  }
  const drive = useDrive({ data, refresh, inTurn, tell: (text) => (setTrouble(''), setToast({ text })), fail: setTrouble })
  const keepBooks = (change, said, { binders, worn, undo } = {}) =>
    inTurn(async () => {
      const latest = await load().catch(() => ({ books }))
      return keep({ books: change(latest.books), binders, ...(worn && { wears: { ...latest.wears, ...worn } }) }, said, undo)
    })
  /** Puts recipes in a book or takes them out. `moves` are pairs of a key and whether it is in. */
  const sortRecipes = (moves, id, said) =>
    inTurn(async () => {
      const latest = await load().catch(() => ({ records }))
      const changed = moves.flatMap(([key, on]) => latest.records.filter((r) => r.key === key && isIn(r, id) !== on).map((r) => withBook(r, id, on)))
      return keep({ records: changed }, said, () => sortRecipes(moves.map(([key, on]) => [key, !on]), id, 'Undone.'))
    })
  async function startBook(name) {
    const book = { id: crypto.randomUUID(), name, changed: new Date().toISOString() }
    if (!(await keepBooks((list) => [...list, book], `Started “${name}”.`))) return
    openBook(book.id)
    go('recipes')
  }
  const nameBook = (name, said) => keepBooks((list) => list.map((b) => (b.id === here.id ? { ...b, name, changed: new Date().toISOString() } : b)), said)
  async function deleteBook() {
    const at = books.findIndex((b) => b.id === here.id)
    const back = async () => {
      const stopped = shares[here.id] && !(await load().catch(() => ({ shares }))).shares[here.id]
      if (!(await keepBooks((list) => list.toSpliced(at, 0, here), stopped ? 'Put back. Its friends link has stopped, so make a new one.' : 'Put back.', { binders: { [here.id]: binder }, worn: wears[here.id] && { [here.id]: wears[here.id] } }))) return
      openBook(here.id)
      main.current?.focus({ preventScroll: true })
    }
    if (!(await keepBooks((list) => list.filter((b) => b.id !== here.id), `Deleted the book “${here.name}”, but not its recipes.${shares[here.id] ? ' Its friends link will stop.' : ''}`, { binders: { [here.id]: null }, undo: back }))) return
    openBook(all.id)
    main.current?.focus({ preventScroll: true }) // The button is gone.
  }
  async function chooseRecipes(moves) {
    if (!moves.length || (await sortRecipes(moves, here.id, 'Saved on this device.'))) go('recipes')
  }
  const styleSlot = `style ${at.id || 'new'}`
  // Fonts of styles still being made, also in another tab.
  const draftFonts = () => Object.keys(localStorage).filter((name) => name.startsWith('typing style ')).flatMap((name) => recall(name)?.font?.files ?? [])
  const savingStyle = useRef(false)
  async function saveStyle(draft) {
    if (savingStyle.current) return
    savingStyle.current = true
    // Another tab may be making a new style from the same draft.
    const style = at.id ? draft : { ...draft, id: crypto.randomUUID() }
    await inTurn(async () => {
      const latest = await load().catch(() => ({ styles, binders }))
      const others = latest.styles.filter((s) => s.id !== style.id)
      const free = freeName(style.name.trim() || 'My style', others.map((s) => s.name))
      const made = { ...style, name: free, changed: new Date().toISOString() }
      const list = latest.styles.some((s) => s.id === made.id) ? latest.styles.map((s) => (s.id === made.id ? made : s)) : [...latest.styles, made]
      if (!(await keep({ styles: list, wears: { ...latest.wears, [here.id]: made.id } }, `Saved the style “${free}”.`))) return
      useStyle(here.id, made)
      typing.write(styleSlot, null)
      go('book')
      const printed = Object.values(latest.binders).flatMap((b) => [b.now?.look.style, b.made?.look.style])
      keepFonts([...[...list, ...printed].flatMap((s) => s?.font?.files ?? []), ...draftFonts()]).catch(() => {}) // Only tidying up.
    }).catch(() => {})
    savingStyle.current = false
  }
  // Not through keep(), which would take away the Undo of what was done just before.
  const wear = (style) =>
    inTurn(async () => {
      try {
        await update((latest) => ({ wears: { ...latest.wears, [here.id]: style } }))
        setData(await load())
      } catch {
        setTrouble('The style of this book could not be saved. The device may be full.')
      }
    })
  const deleteStyle = (style) =>
    inTurn(async () => {
      const { styles: list, wears: worn } = await load().catch(() => ({ styles, wears }))
      // Or a binder printed in it would dress its book in it again.
      const bare = Object.keys(worn).filter((id) => worn[id] === style.id)
      const all = (name) => Object.fromEntries(bare.map((id) => [id, name]))
      const back = () =>
        inTurn(async () => {
          const latest = await load()
          const still = Object.fromEntries(Object.entries(all(style.id)).filter(([id]) => [undefined, usualStyle].includes(latest.wears[id])))
          return keep({ styles: [...latest.styles.filter((s) => s.id !== style.id), style], wears: { ...latest.wears, ...still } }, 'Put back.')
        })
      if (!(await keep({ styles: list.filter((s) => s.id !== style.id), wears: { ...worn, ...all(usualStyle) } }, `Deleted the style “${style.name}”.`, back))) return
      typing.write(styleSlot, null)
      go('book')
    })
  const byId = (ids) => records.filter((r) => ids.includes(idOf(r)))
  // In turn, and read again first: making a PDF takes a while, another tab may
  // have changed it, and Undo must bring back what was saved by then.
  const setBinder = (parts, said) =>
    inTurn(async () => {
      const { binders: latest } = await load().catch(() => ({ binders }))
      const before = latest[here.id]
      const back = () => keep({ binders: { [here.id]: before } }, 'Undone.')
      return keep({ binders: { [here.id]: { now: null, made: null, changed: new Date().toISOString(), ...before, ...parts } } }, said, said && back)
    })
  const madePdf = (pages) => (setBinder({ made: pages }), pages)
  async function filed(pages) {
    if (!pages) return
    if (await setBinder({ now: pages, made: null, changed: new Date().toISOString() }, 'Noted: the sheets are in your binder.')) go('recipes')
  }
  async function openCopy(file) {
    try {
      const copy = readCopy(await file.text())
      const { count, ...changes } = mergeCopy(copy, { records, choices, books, binders, styles, friends })
      for (const text of Object.values(copy.fonts)) await addFontText(text)
      // Lines waiting here may have got their match from the copy.
      const others = records.filter((r) => !changes.records.some((c) => c.key === r.key))
      const { changed, lines } = fillIn(others, changes.choices)
      changes.records.push(...changed)
      const before = records.filter((r) => changes.records.some((c) => c.key === r.key))
      const added = changes.records.filter((c) => !records.some((r) => r.key === c.key)).map((c) => c.key)
      const said = [count.added && `${count.added} added`, count.updated && `${count.updated} updated`, count.kept && `${count.kept} left alone because yours is newer`, lines > 0 && `${plural(lines, 'more line', 'more lines')} got a weight`, changes.books && 'your list of books', changes.styles && 'your book styles', changes.friends && 'your friends', changes.binders && 'what is in your printed binders', count.unread && `${count.unread} could not be read`].filter(Boolean)
      const opened = drive.on ? 'Backup restored' : 'Backup opened'
      await keep(changes, said.length ? `${opened}: ${said.join(', ')}.` : `${opened}. You already had everything in it.`, said.length ? async () => keep({ records: before, gone: added, choices, ...(changes.friends && { friends }), ...(changes.styles && { styles: [...styles, ...(await load()).styles.filter((s) => ![...styles, ...changes.styles].some((known) => known.id === s.id))] }), ...(changes.books && { books: [...books, ...(await load()).books.filter((b) => ![...books, ...changes.books].some((known) => known.id === b.id))] }), binders: Object.fromEntries(Object.keys(changes.binders ?? {}).map((id) => [id, binders[id]])) }, 'Undone.') : undefined)
    } catch (error) {
      setTrouble(error.message)
    }
  }
  async function saveCopy() {
    const fonts = await fontsAsText().catch(() => ({}))
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([makeCopy({ records, choices, books, binders, styles, friends, fonts })], { type: 'application/json' }))
    const now = new Date()
    link.download = `cooktobook-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60000)
  }

  const pals = Object.keys(friends).length > 0
  const categories = [...new Set(mine.map((r) => r.book.recipes[0].category).filter(Boolean))]
  // The recipes that this one can link to.
  const othersOf = (record) => records.filter((r) => r !== record).map((r) => ({ key: r.key, id: idOf(r), title: titleOf(r) }))
  function screen() {
    if (!data) return null
    if (at.screen === 'add' || (at.screen === 'edit' && record)) {
      const key = record && at.screen === 'edit' ? record.key : null
      return (
        <Form
          key={key ?? 'new'}
          bring={!key && ((empty) => <BringBox empty={empty} waiting={found ? regroup(found).length : 0} onDelete={deleteFound} onFile={bringFile} onPhoto={(file) => bringPhoto(file)} />)}
          notes={key ? undefined : typing.read('new')?.notes}
          onNotes={(notes) => typing.write('new', { ...typing.read('new'), notes })}
          book={typing.read(slotOf(key))?.start ?? (key ? record.book : undefined)}
          start={typing.read(slotOf(key))?.text ?? (draft?.key === key ? typedText(draft.book) : key ? typedText(record.book) : undefined)}
          categories={categories}
          checked={key && draft?.key !== key ? typedText(typing.read(slotOf(key))?.start ?? record.book) : undefined}
          onType={(text, start) => (typing.write(slotOf(key), { ...typing.read(slotOf(key)), text, start, books: placeOf(slotOf(key)) }), typing.write('last', slotOf(key)))}
          onNext={next}
          onSave={(typed, start) => saveChecked(draftFrom(typed, start))}
          onCancel={() => {
            // It appears where “Delete it” was: a double tap must not drop what is typed here.
            if (Date.now() - foundGone.current < 500) return
            typing.write(slotOf(key), null)
            setDraft(null)
            go(key ? 'recipe' : 'recipes', at.id)
          }}
          onDelete={key ? () => remove([key]) : undefined}
        />
      )
    }
    if (at.screen === 'paste') return <Paste start={typing.read('pasted') ?? ''} onType={(text) => typing.write('pasted', text)} onNext={(text) => bring(linesOf(text), text) && go('found')} />
    if (at.screen === 'photo' && photo) return <Reading photo={photo.file} step={photo.step} since={photo.since} onCancel={() => (stopReading(), go(photo.more && found ? 'found' : 'add'))} />
    if (at.screen === 'found' && found) {
      // While lines are being corrected nothing is regrouped, or they would jump.
      const one = at.id ? Number(at.id) - 1 : found.length === 1 ? 0 : -1
      if (!found[one]) return <Found recipes={regroup(found)} have={have} onChange={setFound} onAdd={addFound} onDelete={deleteFound} />
      const done = () => {
        const recipes = regroup(found)
        if (found.length === 1 && recipes.length === 1) return checkFound(recipes)
        setFound(recipes)
        go('found')
      }
      return <SortLines key={one} recipe={found[one]} plain={taken} only={found.length === 1} first={one === 0 || Boolean(found[one].apart)} onChange={(lines) => setFound(found.with(one, { ...found[one], lines }))} onNext={done} onDelete={found.length === 1 ? deleteFound : undefined} onPhoto={found.length === 1 && typing.read('found by') === 'photo' ? (file) => bringPhoto(file, true) : undefined} />
    }
    if (at.screen === 'check' && !at.id && draft) return <Checker key="draft" draft={draft} onChange={setDraft} onSave={saveChecked} />
    if (['lines', 'check'].includes(at.screen) && record) {
      return <Lines key={record.key} book={record.book} choices={choices} others={othersOf(record)} categories={categories} start={typing.read(lineSlot(record.key))} onType={(form) => typing.write(lineSlot(record.key), form)} onSave={(form) => saveLine(record, form)} onRemove={(form) => removeLine(record, form)} onText={() => (setToast(null), go('edit', idOf(record)))} />
    }
    if (at.screen === 'share' && record) return <Share key={record.key} book={record.book} />
    if (at.screen === 'shared' && at.id) return <Shared key={at.id} packed={at.id} records={records} onAdd={addShared} />
    if (at.screen === 'recipe' && record) {
      const setBooks = (ids) => {
        const flip = books.find((b) => isIn(record, b.id) !== ids.includes(b.id))
        return sortRecipes([[record.key, ids.includes(flip.id)]], flip.id)
      }
      return <Recipe key={record.key} from={at.from} book={record.book} look={here.id} binder={binder} styles={styles} wears={wears} books={shelf.length > 1 && books.length > 0 ? Object.fromEntries(books.map((b) => [b.id, b.name])) : undefined} inBooks={books.filter((b) => isIn(record, b.id)).map((b) => b.id)} onBooks={setBooks} others={othersOf(record)} />
    }
    if (at.screen === 'book' && mine.length) return <Book key={here.id} id={here.id} styles={styles} wears={wears} onWear={wear} onStyle={(id) => go('style', id)} name={here.id === all.id ? undefined : here.name} onName={here.id === all.id ? undefined : nameBook} book={wholeBook([...mine, ...linked])} linked={linked.map(idOf)} binder={binder} keyOf={(id) => records.find((r) => idOf(r) === id)?.key} inBinder={[...mine.filter((r) => binder?.now?.sheets[r.key]), ...alongIn(binder?.now)].map(idOf)} onMade={(ids, look) => madePdf(wholeBinder(byId(ids), look))} onFiled={filed} onHave={(ids, look) => filed({ ...wholeBinder(byId(ids), look), contents: false })} />
    if (at.screen === 'style' && mine.length && (!at.id || styles.some((s) => s.id === at.id) || typing.read(styleSlot))) {
      const was = styles.find((s) => s.id === at.id)
      const { paper, binding, notes } = remembered(here.id, binder, { wears, styles })
      const kinds = ['food', 'drink'].filter((kind) => mine.some((r) => isDrink(r.book.recipes[0]) === (kind === 'drink')))
      return <StyleMaker key={at.id} start={typing.read(styleSlot) ?? was ?? newStyle(here.id, binder, { wears, styles })} was={Boolean(was)} kinds={kinds} page={{ paper, binding, notes }} onType={(style) => typing.write(styleSlot, style)} onSave={saveStyle} onDelete={() => deleteStyle(was)} />
    }
    if (at.screen === 'changes' && binder?.now) return <Changes key={here.id} own={[...mine, ...alongIn(binder.now)]} linked={linked.filter((r) => !binder.now.sheets[r.key])} binder={binder} onMade={madePdf} onFiled={filed} />
    if (at.screen === 'places' && services.length) return <Places drive={drive} onDone={() => go('recipes')} />
    if (at.screen === 'share-book' && here.id !== all.id && services.length) return <ShareBook key={here.id} book={here} share={shares[here.id]} stories={mine.some((r) => r.book.notes.some((n) => n.kind === 'story'))} usual={Object.values(shares)[0]?.by ?? ''} drive={drive} onChange={changeShare} />
    if (at.screen === 'friends' && !at.id) return <Friends friends={Object.keys(friends)} mine={services.length && records.length ? books.map(({ id, name }) => ({ id, name, shared: Boolean(shares[id]) })) : []} onShare={(id) => (openBook(id), go('share-book'))} />
    if (['friend', 'friends'].includes(at.screen)) {
      const token = tidyToken(at.id)
      const own = Object.values(shares).some(({ url }) => tokenOf(url) === token)
      return <FriendBook key={token} token={token} recipe={at.from[0]} known={Boolean(friends[token])} own={own} onArrive={at.screen === 'friend' && !own ? (book) => addFriend(token, book) : undefined} onAdd={(plain) => addShared((taken) => fromPlain(plain, taken))} onRemove={(name) => removeFriend(token, name)} />
    }
    if (at.screen === 'new') return <NameBook key="new" onName={startBook} />
    if (at.screen === 'rename' && here.id !== all.id) return <NameBook key={here.id} was={here.name} onName={async (name) => (await nameBook(name, `This book is now called “${name}”.`)) && go('recipes')} />
    if (at.screen === 'choose' && here.id !== all.id && records.length) return <ChooseRecipes key={here.id} here={here} everything={records} onSave={chooseRecipes} />
    return <Recipes drive={services.length ? drive : undefined} alone={!pals} shelf={shelf} here={here} everything={records} onOpen={openBook} onDeleteBook={deleteBook} records={mine} sheets={[...mine, ...alongIn(binder?.now)]} binder={binder} onFiled={() => filed(binder.made)} onForget={() => setBinder({ made: null })} onSaveCopy={saveCopy} onOpenCopy={openCopy} onTakeOut={takeOut} onDelete={remove} />
  }

  // Where Back goes from a screen: its name and address.
  function above() {
    if (at.screen === 'check' && !at.id) return draft.key ? ['Edit recipe', linkTo('edit', idOf(draft))] : ['Add a recipe', '#add']
    if (['paste', 'photo'].includes(at.screen)) return ['Add a recipe', '#add']
    if (at.screen === 'found') return found.length > 1 && at.id ? ['Recipes found', '#found'] : ['Add a recipe', '#add']
    if (at.screen === 'recipe') {
      const step = at.from.findIndex((id) => records.some((r) => idOf(r) === id))
      if (step >= 0) return [titleOf(records.find((r) => idOf(r) === at.from[step])), linkTo('recipe', at.from[step], at.from.slice(step + 1))]
    }
    if (['lines', 'edit', 'check', 'share'].includes(at.screen)) return [titleOf(record), linkTo('recipe', at.id)]
    if (at.screen === 'style') return ['Print this book', '#book']
    if (at.screen === 'friends' && at.from.length) return ['The book', linkTo('friends', at.id)]
    if (at.screen === 'friends' && at.id) return ['Friends', '#friends']
    return [here.name, '#recipes']
  }
  // A style that was not saved is dropped. Typed text is kept.
  function leave() {
    if (at.screen === 'style') typing.write(styleSlot, null)
  }

  const shown = screen()
  // An address that leads nowhere shows the list, so ask what is shown.
  const [name, up] = shown && shown.type !== Recipes ? above() : []
  const synced = drive.on && !drive.moved && !up
  const offer = services.length > 0 && !drive.on && !up && records.length > 0
  return (
    <>
      <header class={up && 'stay'}>
        {up ? (
          <a class="back" href={up} aria-label={`Back to ${name}`} onClick={leave}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12H5M11 5l-7 7 7 7" /></svg>
            <span>{name}</span>
          </a>
        ) : (
          <a class="brand" href="#recipes">
            <svg viewBox="0 0 512 512" aria-hidden="true"><path fill="var(--go)" d="M0 0h512v512H0z" /><path fill="var(--on-go)" d="M256 164c-36-26-84-34-140-30v218c56-4 104 4 140 30 36-26 84-34 140-30V134c-56-4-104 4-140 30z" /><path fill="none" stroke="var(--go)" stroke-width="14" stroke-linecap="round" d="M256 170v204M152 188c24 0 46 4 66 12M152 236c24 0 46 4 66 12M152 284c24 0 46 4 66 12M360 188c-24 0-46 4-66 12M360 236c-24 0-46 4-66 12" /></svg>
            <span class={offer && 'unseen'}>CookToBook</span>
          </a>
        )}
        <div class="row">
          {shown?.type === SortLines && shown.props.recipe.lines.some((line) => line.plain) && <AsTaken on={taken} onChange={setTaken} />}
          {pals && !up && <a class="btn cloud" href="#friends" aria-label="Friends"><People /><span class="word">Friends</span></a>}
          {synced && <SyncButton drive={drive} />}
          {offer && <a class="btn cloud" href="#places" aria-label="Sync"><Cloud />{pals ? <span class="word">Sync</span> : 'Sync'}</a>}
          {mine.length > 0 && !up && <a class="btn" href="#book" aria-label="Print this book">Print<span class={(synced || offer) && 'word'}> this book</span></a>}
        </div>
        {greeting && pals && !up && (
          <div class="hint" role="status">
            <p><strong>“{greeting}” is added to your friends.</strong> Find it here any time.</p>
            <button onClick={() => greet(null)}>Got it</button>
          </div>
        )}
      </header>
      <main ref={main} tabIndex={-1}>
        {shown}
      </main>
      <div class="toast" role="status">
        {trouble && <p class="trouble" role="alert">{trouble} <button onClick={() => setTrouble('')}>Close</button></p>}
        {drive.many > 0 && !trouble && <ManyGone drive={drive} />}
        {toast && !trouble && !drive.many && (
          <p>
            {toast.text} {toast.undo && <button onClick={toast.undo}>Undo</button>}
          </p>
        )}
      </div>
    </>
  )
}
