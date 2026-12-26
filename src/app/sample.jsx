// Purpose: a sample page made by the real typesetter, for a style that has no
// ready-made picture.
//
// Rules and pitfalls:
// - The first one on a device downloads the typesetter, like the first PDF.
// - The last page stays in sight while the next one is made.
// - It is shown as an image, so nothing inside the picture can reach the app.
import { useEffect, useState } from 'preact/hooks'
import { FontProblem } from '../book/own-fonts.js'
import { bookOf, sampleRecipe } from '../book/sample.js'

let recipe
export function Sample({ style, paper, binding, notes, units }) {
  const [state, setState] = useState({}) // { url, share, trouble }
  // The name does not show, and may be empty while it is typed.
  const look = { ...style, id: 'sample', name: 'sample', changed: '2026-01-01T00:00:00.000Z' }
  const options = JSON.stringify({ style: look, paper, binding, notes, units, batch: 1 })
  useEffect(() => {
    let wanted = true
    async function make() {
      try {
        const { makePicture } = await import('../book/pdf.js')
        recipe ??= bookOf([sampleRecipe])
        const picture = await makePicture(recipe, JSON.parse(options), (share) => wanted && setState((now) => ({ ...now, share })))
        if (wanted) setState({ url: URL.createObjectURL(new Blob([picture], { type: 'image/svg+xml' })) })
      } catch (error) {
        console.error(error)
        if (wanted) setState({ trouble: error instanceof FontProblem ? error.message : 'The sample page could not be made. Check the connection and reload the page.' })
      }
    }
    make()
    return () => (wanted = false)
  }, [options])
  useEffect(() => () => state.url && URL.revokeObjectURL(state.url), [state.url])

  const { url, share, trouble } = state
  return (
    <div class="page live" style={{ aspectRatio: paper === 'a4' ? '210 / 297' : '8.5 / 11' }}>
      {url ? <img src={url} alt="A sample page in this style" /> : <p class={trouble && 'wrong'}>{trouble ?? (share < 1 ? `Getting the typesetter, 11 MB, once: ${Math.floor(share * 100)}%` : 'Setting the page…')}</p>}
    </div>
  )
}
