// Purpose: the button that makes a PDF, how far it is, and the download link.
//
// Rules and pitfalls:
// - Give it a `key` that holds everything the PDF depends on. A change then
//   starts it afresh, so an outdated PDF is never offered.
import { useEffect, useRef, useState } from 'preact/hooks'
import { haveTypst } from '../book/typesetter.js'

/** `contents()` returns what makePdf() needs: [book, options]. */
export function PdfButton({ name, label, ready, disabled, contents, children }) {
  const [state, setState] = useState({}) // { step: 'getting' | 'setting' | 'ready' | 'failed', share }
  const [have, setHave] = useState(true)
  const gone = useRef(false)
  const url = useRef()
  useEffect(() => {
    haveTypst().then((it) => gone.current || setHave(it))
    return () => {
      gone.current = true
      if (url.current) URL.revokeObjectURL(url.current)
    }
  }, [])

  async function make() {
    const show = (next) => gone.current || setState(next)
    show({ step: 'getting', share: 0 })
    try {
      const { makePdf } = await import('../book/pdf.js')
      const pdf = await makePdf(...contents(), (share) => show(share < 1 ? { step: 'getting', share } : { step: 'setting' }))
      if (gone.current) return
      setHave(true)
      url.current = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }))
      show({ step: 'ready' })
    } catch (error) {
      console.error(error)
      show({ step: 'failed' })
    }
  }

  const file = `${name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'recipes'}.pdf`
  return (
    <div class="field" role="status">
      {state.step === 'ready' ? (
        <>
          <p><strong>{ready}</strong></p>
          <a class="btn go" href={url.current} download={file}>Download PDF</a>
        </>
      ) : state.step === 'getting' || state.step === 'setting' ? (
        <>
          <p>{state.step === 'setting' || have ? 'Setting the pages…' : `Getting the typesetter, 11 MB: ${Math.floor(state.share * 100)}%`}</p>
          <progress max="1" value={state.step === 'setting' || have ? undefined : state.share} aria-label="Progress" />
        </>
      ) : (
        <>
          {state.step === 'failed' && <p class="wrong">The PDF could not be made. Check the connection, reload the page and try again.</p>}
          <button class="btn go" disabled={disabled} onClick={make}>{label}</button>
          {!have && <small>The first PDF on this device downloads 11 MB, once. After that it works offline.</small>}
          {children}
        </>
      )}
    </div>
  )
}
