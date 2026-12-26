// Purpose: the words of one ingredient line, to highlight and give a type.
//
// Rules and pitfalls:
// - Highlighting is our own, not the browser's text selection, because phones put
//   their copy menu over that. Up and down still scrolls the page, so a finger that
//   leaves the row may be taken for scrolling: tapping the first and the last word
//   always works, and so does the keyboard.
// - Words of one mark are drawn as one block. setPart() joins neighbours of one
//   type, so there is no button to split or to combine.
// - Hebrew and Arabic words that stand together run from the right.
// - While sliding, the row holds the pointer, so the click at the end is not a tap.
import { useRef } from 'preact/hooks'

const icons = {
  quantity: 'M7 3 5 15M13 3l-2 12M3 7h13M2 11h13',
  unit: 'M3 5h10l-1 10H4zM13 7h2.5v4H12.6',
  brand: 'M9.5 2.5H15v5.5L8 15.5 2.5 10zM12 5.7v.1',
  ingredient: 'M4 14C4 8 8 4 14 4c0 6-4 10-10 10zM4 14l5-5',
  preparation: 'M3 15 13 4.5c1.6-1.6 3.2 0 2 1.6L9 13zM3 15l3.2-.8',
}
export const Icon = ({ part }) =>
  icons[part] ? (
    <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={icons[part]} />
    </svg>
  ) : null

/**
 * The line cut into words. `on` says that a word goes on in the block of the one
 * before it. `after` is what stands behind it without being a word, such as a comma.
 */
export function wordsOf({ original, marks }) {
  const words = []
  const cut = (from, to, part) => {
    const first = words.length
    for (const m of original.slice(from, to).matchAll(/[^\s,;()]+/g)) {
      if (/[\p{L}\p{N}]/u.test(m[0])) words.push({ start: from + m.index, end: from + m.index + m[0].length, part, on: part !== 'none' && words.length > first })
    }
    // Such as an ingredient that is only an emoji.
    if (part !== 'none' && words.length === first) words.push({ start: from, end: to, part, on: false })
  }
  let at = 0
  for (const m of marks) {
    cut(at, m.start, 'none')
    cut(m.start, m.end, m.part)
    at = m.end
  }
  cut(at, original.length, 'none')
  return words.map((w, i) => ({ ...w, text: original.slice(w.start, w.end), after: original.slice(w.end, words[i + 1]?.start ?? original.length).trim(), before: i ? '' : original.slice(0, w.start).trim() }))
}

/** From the first to the last highlighted word. */
export const ends = ({ from, to }) => [Math.min(from, to), Math.max(from, to)]

/** What is highlighted after a tap on word `i`. A tap further on takes the words in between too. */
export function tapped(held, i) {
  if (!held) return { from: i, to: i }
  const [first, last] = ends(held)
  if (first === i && last === i) return null
  if (i >= first && i <= last) return { from: i, to: i }
  return { from: i < first ? last : first, to: i }
}

const fromRight = /[\p{Script=Hebrew}\p{Script=Arabic}]/u

/** `held` is what is highlighted, { from, to } or null. */
export function Words({ words, held, onHold, children }) {
  const slide = useRef(null)
  const slid = useRef(false)
  const [first, last] = held ? ends(held) : [-1, -1]
  const down = (e) => {
    const word = e.target.closest('[data-word]')
    slid.current = false
    slide.current = word && e.isPrimary !== false && !e.button ? { from: Number(word.dataset.word), to: null, was: held } : null
  }
  const move = (e) => {
    // Let go outside the row, before it held the pointer.
    if (slide.current && !e.buttons) return up()
    const now = slide.current
    const word = now && document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-word]')
    if (!word || !e.currentTarget.contains(word)) return
    const to = Number(word.dataset.word)
    if (to === (now.to ?? now.from)) return
    if (now.to === null) e.currentTarget.setPointerCapture?.(e.pointerId)
    now.to = to
    slid.current = true
    onHold({ from: now.from, to })
  }
  const up = () => {
    slide.current = null
    // The click comes right after this, if at all.
    setTimeout(() => (slid.current = false))
  }
  const cancel = () => {
    if (slide.current && slide.current.to !== null) onHold(slide.current.was)
    slide.current = null
    slid.current = false
  }
  const word = (w, i) => {
    const inside = words[i + 1]?.on
    return (
      <span key={w.start} class={inside ? '' : 'last'}>
        {w.before}
        <button type="button" data-word={i} class={`mark ${w.part} ${w.on ? 'on' : ''}`} aria-pressed={i >= first && i <= last} aria-label={`${w.text}, ${w.part === 'none' ? 'not used' : w.part}`} onClick={() => slid.current || onHold(tapped(held, i))}>
          {!w.on && <Icon part={w.part} />}
          <span>{w.text}{inside && w.after && ` ${w.after}`}</span>
        </button>
        {!inside && w.after}
      </span>
    )
  }
  const row = []
  words.forEach((w, i) => {
    if (!fromRight.test(w.text)) row.push(word(w, i))
    else if (i && fromRight.test(words[i - 1].text)) row.at(-1).push(word(w, i))
    else row.push([word(w, i)])
  })
  return (
    <div class="text words" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}>
      {children}
      {row.map((one) => (Array.isArray(one) ? <span key={`right ${one[0].key}`} class="right" dir="rtl">{one}</span> : one))}
    </div>
  )
}
