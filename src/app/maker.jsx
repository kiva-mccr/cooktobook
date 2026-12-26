// Purpose: makes a PDF from a button, and shows how far it is.
//
// Rules and pitfalls:
// - Call `again` when a setting changes: the finished PDF is then out of date,
//   and one still being made must not appear.
import { useEffect, useRef, useState } from 'preact/hooks'
import { makePdf } from '../book/background.js'
import { FontProblem } from '../book/own-fonts.js'
import { haveTypst } from '../book/typesetter.js'

/** How many sheets a PDF has, or undefined if it cannot be read. */
export const sheetCount = (pdf) => Number(new TextDecoder('latin1').decode(pdf).match(/\/Type\s*\/Pages\b[^>]*?\/Count (\d+)/)?.[1]) || undefined

export const fileName = (title) => `${title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'recipes'}.pdf`

export function useMaker() {
  const [state, setState] = useState({}) // { step: 'getting' | 'setting' | 'ready' | 'failed', share, url, sheets }
  const [have, setHave] = useState() // undefined until it is known
  const run = useRef(0)
  useEffect(() => {
    haveTypst().then(setHave)
    return () => run.current++
  }, [])
  useEffect(() => () => state.url && URL.revokeObjectURL(state.url), [state.url])

  const again = () => (run.current++, setState({}))
  /** Resolves to whether the PDF is there and still wanted. */
  async function make(book, options) {
    const mine = ++run.current
    const show = (next) => mine === run.current && setState(next)
    show({ step: 'getting', share: 0 })
    try {
      const pdf = await makePdf(book, options, (share) => show(share < 1 ? { step: 'getting', share } : { step: 'setting' }))
      if (mine !== run.current) return false
      setHave(true)
      show({ step: 'ready', url: URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' })), sheets: sheetCount(pdf) })
      return true
    } catch (error) {
      console.error(error)
      show({ step: 'failed', why: error instanceof FontProblem ? error.message : undefined })
      return false
    }
  }
  return { state, have, again, make, onHave: () => setHave(true) }
}

/** Said before the first PDF on a device. */
export const FirstTime = ({ maker }) => maker.have === false && <small>The first PDF on this device downloads 11 MB, once. After that it works offline.</small>

/** The button, or how far it is. `children` are shown under the button. */
export function MakeButton({ maker, label = 'Make the PDF', disabled, onClick, children }) {
  const { state, have } = maker
  if (state.step === 'getting' || state.step === 'setting') {
    const waiting = state.step === 'setting' || have !== false
    return (
      <>
        <p>{waiting ? 'Setting the pages…' : `Getting the typesetter, 11 MB: ${Math.floor(state.share * 100)}%`}</p>
        <progress max="1" value={waiting ? undefined : state.share} aria-label="Progress" />
      </>
    )
  }
  return (
    <>
      {state.step === 'failed' && <p class="wrong">{state.why ?? 'The PDF could not be made. Check the connection, reload the page and try again.'}</p>}
      <button class="btn go" disabled={disabled} onClick={onClick}>{label}</button>
      {children}
    </>
  )
}

/** Says how many lines will print without a weight, if any. */
export const Waiting = ({ lines }) => lines > 0 && <small>{lines === 1 ? '1 line is' : `${lines} lines are`} still waiting to be checked, and will print without a weight.</small>
