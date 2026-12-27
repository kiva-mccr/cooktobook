// Notes: shelf.js.md
import { useRef } from 'preact/hooks'
import { keepFonts } from '../book/own-fonts.js'
import { freeName, usualStyle } from '../book/style.js'
import { all, idOf, isIn, titleOf, withBook } from './books.js'
import { useStyle } from './book.jsx'
import { go } from './place.js'
import { oneAtATime } from './one-at-a-time.js'
import { recall } from './remember.js'
import { counted } from './select.jsx'
import { load, update } from './store.js'

/** All that can be done to books, styles and binders. */
export function useShelf({
  at,
  typing,
  records,
  books,
  binders,
  styles,
  wears,
  shares,
  here,
  main,
  savedNow,
  keep,
  inTurn,
  setData,
  setOpen,
  setTrouble,
}) {
  const binder = binders[here.id]
  function openBook(id) {
    setOpen(id)
    try {
      localStorage.setItem('open book', id)
    } catch {}
  }
  const keepBooks = (change, said, { binders, worn, undo } = {}) =>
    inTurn(async () => {
      const latest = await savedNow()
      return keep({ books: change(latest.books), binders, ...(worn && { wears: { ...latest.wears, ...worn } }) }, said, undo)
    })
  /** Puts recipes in a book or takes them out. `moves` are pairs of a key and whether it is in. */
  const sortRecipes = (moves, id, said) =>
    inTurn(async () => {
      const latest = await savedNow()
      const changed = moves.flatMap(([key, on]) =>
        latest.records.filter((r) => r.key === key && isIn(r, id) !== on).map((r) => withBook(r, id, on)),
      )
      return keep({ records: changed }, said, () =>
        sortRecipes(
          moves.map(([key, on]) => [key, !on]),
          id,
          'Undone.',
        ),
      )
    })
  async function startBook(name) {
    const book = { id: crypto.randomUUID(), name, changed: new Date().toISOString() }
    if (!(await keepBooks((list) => [...list, book], `Started “${name}”.`))) return
    openBook(book.id)
    go('recipes')
  }
  const nameBook = (name, said) =>
    keepBooks((list) => list.map((b) => (b.id === here.id ? { ...b, name, changed: new Date().toISOString() } : b)), said)
  async function deleteBook() {
    const at = books.findIndex((b) => b.id === here.id)
    const back = async () => {
      const stopped = shares[here.id] && !(await savedNow()).shares[here.id]
      if (
        !(await keepBooks(
          (list) => list.toSpliced(at, 0, here),
          stopped ? 'Put back. Its friends link has stopped, so make a new one.' : 'Put back.',
          { binders: { [here.id]: binder }, worn: wears[here.id] && { [here.id]: wears[here.id] } },
        ))
      )
        return
      openBook(here.id)
      main.current?.focus({ preventScroll: true })
    }
    if (
      !(await keepBooks(
        (list) => list.filter((b) => b.id !== here.id),
        `Deleted the book “${here.name}”, but not its recipes.${shares[here.id] ? ' Its friends link will stop.' : ''}`,
        { binders: { [here.id]: null }, undo: back },
      ))
    )
      return
    openBook(all.id)
    main.current?.focus({ preventScroll: true }) // The button is gone.
  }
  async function chooseRecipes(moves) {
    if (!moves.length || (await sortRecipes(moves, here.id, 'Saved on this device.'))) go('recipes')
  }
  async function takeOut(keys) {
    const what = keys.length === 1 ? `“${titleOf(records.find((r) => r.key === keys[0]))}”` : counted(keys.length)
    if (
      !(await sortRecipes(
        keys.map((key) => [key, false]),
        here.id,
        `Took ${what} out of ${here.name}. Still under All recipes.`,
      ))
    )
      return false
    main.current?.focus({ preventScroll: true })
    return true
  }
  const styleSlot = `style ${at.id || 'new'}`
  // Fonts of styles still being made, also in another tab.
  const draftFonts = () =>
    Object.keys(localStorage)
      .filter((name) => name.startsWith('typing style '))
      .flatMap((name) => recall(name)?.font?.files ?? [])
  const savingStyle = useRef(false)
  function saveStyle(draft) {
    // Another tab may be making a new style from the same draft.
    const style = at.id ? draft : { ...draft, id: crypto.randomUUID() }
    return oneAtATime(savingStyle, () =>
      inTurn(async () => {
        const latest = await savedNow()
        const others = latest.styles.filter((s) => s.id !== style.id)
        const free = freeName(
          style.name.trim() || 'My style',
          others.map((s) => s.name),
        )
        const made = { ...style, name: free, changed: new Date().toISOString() }
        const list = latest.styles.some((s) => s.id === made.id)
          ? latest.styles.map((s) => (s.id === made.id ? made : s))
          : [...latest.styles, made]
        if (!(await keep({ styles: list, wears: { ...latest.wears, [here.id]: made.id } }, `Saved the style “${free}”.`))) return
        useStyle(here.id, made)
        typing.write(styleSlot, null)
        go('book')
        const printed = Object.values(latest.binders).flatMap((b) => [b.now?.look.style, b.made?.look.style])
        keepFonts([...[...list, ...printed].flatMap((s) => s?.font?.files ?? []), ...draftFonts()]).catch(() => {}) // Only tidying up.
      }),
    ).catch(() => {})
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
      const { styles: list, wears: worn } = await savedNow()
      // Or a binder printed in it would dress its book in it again.
      const bare = Object.keys(worn).filter((id) => worn[id] === style.id)
      const all = (name) => Object.fromEntries(bare.map((id) => [id, name]))
      const back = () =>
        inTurn(async () => {
          const latest = await load()
          const still = Object.fromEntries(
            Object.entries(all(style.id)).filter(([id]) => [undefined, usualStyle].includes(latest.wears[id])),
          )
          return keep(
            { styles: [...latest.styles.filter((s) => s.id !== style.id), style], wears: { ...latest.wears, ...still } },
            'Put back.',
          )
        })
      if (
        !(await keep(
          { styles: list.filter((s) => s.id !== style.id), wears: { ...worn, ...all(usualStyle) } },
          `Deleted the style “${style.name}”.`,
          back,
        ))
      )
        return
      typing.write(styleSlot, null)
      go('book')
    })
  const byId = (ids) => records.filter((r) => ids.includes(idOf(r)))
  // In turn, and read again first: making a PDF takes a while, another tab may
  // have changed it, and Undo must bring back what was saved by then.
  const setBinder = (parts, said) =>
    inTurn(async () => {
      const { binders: latest } = await savedNow()
      const before = latest[here.id]
      const back = () => keep({ binders: { [here.id]: before } }, 'Undone.')
      return keep(
        { binders: { [here.id]: { now: null, made: null, changed: new Date().toISOString(), ...before, ...parts } } },
        said,
        said && back,
      )
    })
  const madePdf = (pages) => (setBinder({ made: pages }), pages)
  async function filed(pages) {
    if (!pages) return
    if (await setBinder({ now: pages, made: null, changed: new Date().toISOString() }, 'Noted: the sheets are in your binder.'))
      go('recipes')
  }
  return {
    openBook,
    sortRecipes,
    startBook,
    nameBook,
    deleteBook,
    chooseRecipes,
    takeOut,
    styleSlot,
    saveStyle,
    wear,
    deleteStyle,
    byId,
    setBinder,
    madePdf,
    filed,
  }
}
