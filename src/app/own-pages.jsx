// Notes: own-pages.jsx.md
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { makePages, stopPages } from '../book/background.js'
import { FontProblem } from '../book/own-fonts.js'
import { numbered } from '../book/pages.js'

const names = { title: 'Title', contents: 'Contents', chapter: 'Chapter', recipe: 'Recipe', index: 'Index' }

/** `have` is whether the typesetter is on this device, or undefined while that is not known. */
export function OwnPages({ have, onHave, book, options, children }) {
  const [asked, setAsked] = useState(false)
  const [at, setAt] = useState('recipe')
  const [pages, setPages] = useState() // [{ name, url }]
  const [state, setState] = useState({}) // { busy, share, trouble }
  const wanted = asked || have
  const latest = useRef()
  latest.current = { book, options, wanted }
  const run = useRef({ version: 0, going: false }).current
  const bookText = useMemo(() => wanted && JSON.stringify(book), [wanted, book])

  /** Shows these pages, and of the last ones only those named in `keep`. */
  function put(made, keep = []) {
    const next = made.map(({ name, picture }) => ({ name, url: URL.createObjectURL(picture) }))
    setPages((last = []) => {
      const all = [...last.filter(({ name }) => keep.includes(name)), ...next]
      return Object.keys(names).flatMap((name) => all.filter((page) => page.name === name))
    })
  }

  async function make() {
    if (run.going) return
    run.going = true
    while (run.done !== run.version && !run.closed) {
      run.done = run.version
      const show = (next) => !run.closed && setState({ busy: true, ...next })
      try {
        const { book, options } = latest.current
        const made = await makePages(book, options, true, (share) => show(share < 1 && { share }))
        if (run.closed) break
        const later = numbered(options)
        // Until the page numbers are known, the last lists stay.
        put(made, later)
        onHave()
        if (later.length && run.done === run.version) {
          run.slow = true
          const all = await makePages(book, options, false)
          run.slow = false
          if (run.closed) break
          put(all)
        }
        show({ busy: run.done !== run.version })
      } catch (error) {
        run.slow = false
        console.error(error)
        show({
          busy: run.done !== run.version,
          trouble: error instanceof FontProblem ? error.message : 'Your pages could not be made. Check the connection and try again.',
        })
      }
    }
    run.going = false
  }
  // The button that was pressed goes away, and the focus with it.
  const place = useRef()
  const press = (then) => () => (place.current.focus(), then())
  useEffect(() => {
    if (!wanted) return
    run.version++
    setState((now) => ({ ...now, busy: true }))
    // Not at every key while a title is typed.
    const timer = setTimeout(make, run.version > 1 ? 400 : 0)
    return () => clearTimeout(timer)
  }, [wanted, bookText, JSON.stringify(options)])
  const shown = useRef([])
  useEffect(() => {
    for (const { url } of shown.current) if (!pages?.some((page) => page.url === url)) URL.revokeObjectURL(url)
    shown.current = pages ?? []
  }, [pages])
  useEffect(
    () => () => {
      run.closed = true
      // The style maker needs the typesetter next, and would wait for seconds.
      if (run.slow) stopPages()
      for (const { url } of shown.current) URL.revokeObjectURL(url)
    },
    [],
  )

  const { busy, share, trouble } = state
  if (pages && !trouble) {
    const now = pages.find((page) => page.name === at) ?? pages.find((page) => page.name === 'recipe')
    return (
      <figure ref={place} tabIndex={-1}>
        <div class="pages" role="group" aria-label="Pages">
          {pages.map(({ name, url }) => (
            <button key={name} aria-pressed={name === now.name} onClick={() => setAt(name)}>
              <img src={url} alt="" />
              {names[name]}
            </button>
          ))}
        </div>
        <div class="page live">
          <img src={now.url} alt={`${names[now.name]} page of your book`} />
        </div>
        <figcaption class="soft" role="status">
          {busy ? 'Setting your pages…' : 'Pages from your own book.'}
        </figcaption>
      </figure>
    )
  }
  return (
    <figure ref={place} tabIndex={-1}>
      {trouble && (
        <p class="wrong" role="alert">
          {trouble}
        </p>
      )}
      {busy ? (
        <>
          <p role="status">
            {share === undefined || have ? 'Setting your pages…' : `Getting the typesetter, 11 MB: ${Math.floor(share * 100)}%`}
          </p>
          <progress max="1" value={have ? undefined : share} aria-label="Progress" />
        </>
      ) : trouble ? (
        <button class="btn" onClick={press(() => (run.version++, setState({ busy: true }), make()))}>
          Try again
        </button>
      ) : (
        have === false && (
          <>
            <button class="btn" onClick={press(() => setAsked(true))}>
              See my own pages
            </button>
            <small>Downloads 11 MB, once.</small>
          </>
        )
      )}
      {children && (
        <>
          {children}
          <figcaption class="soft">A sample page in this style.</figcaption>
        </>
      )}
    </figure>
  )
}
