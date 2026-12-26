// Purpose: the bar under the list while recipes are being selected: taking them
// out of the open book, or deleting them.
//
// Rules and pitfalls:
// - These two are kept apart in words and looks. Taking out leaves the recipe in
//   its other books and under "All recipes". Deleting removes it from all of
//   them, so it asks first and names the other books.
// - The delete button can land where the finger just was, so it ignores a quick
//   second tap.
// - A search can hide selected recipes. They still count, so the bar says so.
import { useEffect, useId, useRef, useState } from 'preact/hooks'

export const counted = (n) => (n === 1 ? '1 recipe' : `${n} recipes`)
const title = (record) => record.book.recipes[0].title

/**
 * `picked` are the selected records, `hidden` how many of them are not in sight,
 * `others` gives the names of the other books a record is in, and `from` is the
 * name of the open book, if recipes can be taken out of it.
 */
export function SelectBar({ picked, hidden, others, many, from, onTakeOut, onDelete }) {
  // What is asked about. Selecting something else takes the question away.
  const [asked, setAsked] = useState(null)
  const keys = picked.map((r) => r.key).join()
  const asking = picked.length > 0 && asked === keys
  const keep = useRef()
  const ask = useRef()
  const question = useId()
  const since = useRef()
  useEffect(() => setAsked(null), [keys])
  useEffect(() => {
    if (!asking) return
    since.current = performance.now()
    keep.current.focus()
  }, [asking])
  const n = picked.length
  const one = n === 1
  if (asking) {
    const shared = picked.filter((r) => others(r).length)
    const names = [...new Set(shared.flatMap(others))].join(', ')
    const which = one ? 'It is' : shared.length === 1 ? `“${title(shared[0])}” is` : `${shared.length} of them are`
    const no = () => (setAsked(null), setTimeout(() => ask.current?.focus()))
    return (
      <div class="bar act" role="group" aria-labelledby={question} onKeyDown={(e) => e.key === 'Escape' && no()}>
        <p id={question}>
          <strong>Delete {one ? `“${title(picked[0])}”` : counted(n)}{many && ' from every book'}?</strong>
          {hidden > 0 && ` Your search hides ${hidden} of them.`}
          {shared.length > 0 && ` ${which} also in ${names}, and will be gone from there too.`}
        </p>
        <div class="row">
          <button class="btn stop sure" onClick={() => performance.now() - since.current > 500 && onDelete()}>Delete {one ? 'it' : counted(n)}</button>
          <button class="btn" ref={keep} aria-describedby={question} onClick={no}>Keep {one ? 'it' : 'them'}</button>
        </div>
      </div>
    )
  }
  return (
    <div class="bar act">
      <p role="status"><strong>{n ? `${n} selected` : 'Tap the recipes to remove.'}</strong>{hidden > 0 && ` Your search hides ${hidden} of them.`}</p>
      <div class="row">
        {from && <button class="btn" disabled={!n} onClick={onTakeOut}>Take out of {from}</button>}
        <button class="btn stop" ref={ask} disabled={!n} onClick={() => setAsked(keys)}>{many ? 'Delete from every book' : 'Delete'}</button>
      </div>
    </div>
  )
}
