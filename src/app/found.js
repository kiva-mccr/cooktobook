// Purpose: recipes brought in from pasted text, a file or a photo: from reading
// them until they are added.
//
// Rules and pitfalls:
// - What was pasted or opened is kept like a recipe being typed, under "pasted"
//   and "found", until it is added. It never replaces a recipe that is being typed,
//   or others that wait. Only the same text, pasted again with changes, replaces
//   itself.
// - Reading takes a while. By then the user may be on another screen, or have
//   added or deleted what waited, so look again before changing anything.
// - `adding` is shared with adding a recipe from a friend: one at a time.
import { useRef, useState } from 'preact/hooks'
import { makeRecipe, newId, slug, typedText } from '../engine/recipe.js'
import { sortPhoto } from '../engine/photo-text.js'
import { isOn, regroup, sortText, titleOf as foundTitle, typedOf } from '../engine/sort-text.js'
import { all, idOf, titleOf } from './books.js'
import { isTyped } from './form.jsx'
import { marksFor } from '../engine/unsure.js'
import { go, linkTo, place } from './place.js'
import { recall, remember } from './remember.js'
import { counted } from './select.jsx'
import { load, newRecord } from './store.js'
import { readFile, Unreadable } from './word.js'

/** What is waiting to be added, and everything that can happen to it. */
export function useFound({ typing, records, choices, here, main, adding, keep, inTurn, setDraft, setToast, setTrouble }) {
  const [found, setFoundNow] = useState(() => typing.read('found')) // recipes brought in, not added yet
  const setFound = (recipes) => {
    setFoundNow(recipes)
    if (typing.write('found', recipes)) return
    // The recipes matter more than the photo as it was taken.
    const lighter = recipes.map((r) => ({ ...r, lines: r.lines.map(({ plain, ...line }) => line) }))
    if (typing.write('found', lighter)) setFoundNow(lighter)
    else setTrouble('This is too much for the browser to remember. Add these recipes before you close the page, or they are gone.')
  }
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
  return { found, setFound, photo, have, bring, bringFile, bringPhoto, stopReading, deleteFound, foundGone, checkFound, addFound }
}
