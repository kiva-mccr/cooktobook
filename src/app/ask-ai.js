// Purpose: the request someone can paste into the AI they use, and reading a
// style from its answer.
//
// Rules and pitfalls:
// - The app never talks to an AI. People copy the request and paste the answer.
// - An answer is only trusted for values on our own lists. Anything else is left
//   as it was, and named.
import { readable } from '../book/style.js'

const about = {
  letters: { clear: 'plain and very readable', classic: 'newspaper serif', sturdy: 'firm serif', old: 'old book, light', warm: 'soft, friendly serif', typed: 'typewriter' },
  size: { small: '', medium: '', large: '' },
  title: { left: '', centered: '' },
  steps: { circles: '', plain: '' },
  weights: { bold: '', brackets: '' },
}
const said = { letters: 'lettering', size: 'text size', title: 'title', steps: 'step numbers', weights: 'weights' }

export const request = (wish) => `Design a look for my printed recipe book. What I want: ${wish.trim() || 'surprise me'}

Answer with only these seven lines, choosing one of the listed values for each:
name: a short name for the look
${Object.entries(about).map(([part, values]) => `${part}: ${Object.entries(values).map(([value, text]) => (text ? `${value} (${text})` : value)).join(' | ')}`).join('\n')}
color: one dark color for titles and lines, as a hex code such as #7a2e1d`

/** Returns the choices found, the name if there is one, and what to tell. */
export function readAnswer(answer) {
  const found = {}
  const odd = []
  let [name, pale] = ['', false]
  for (const line of answer.split('\n')) {
    // An AI may add "- ", "**" or quotes around the parts.
    const [, key, raw] = line.match(/^[\s*\-`"]*(\w+)[*`"]*\s*:[\s*`"]*(.*?)[\s*`",.]*$/) ?? []
    const part = key?.toLowerCase().replace('colour', 'color')
    const value = raw?.toLowerCase().replace(/\s*\(.*$/, '') // "old (old book, light)"
    if (part === 'name') name = raw.slice(0, 40)
    else if (part === 'color') {
      const color = value.match(/#[0-9a-f]{6}(?![0-9a-f])/)?.[0]
      if (color) [found.color, pale] = [readable(color), readable(color) !== color]
      else odd.push('color')
    } else if (Object.hasOwn(about, part ?? '')) {
      if (Object.hasOwn(about[part], value)) found[part] = value
      else odd.push(said[part])
    }
  }
  if (!Object.keys(found).length) return { text: 'No style found in that. Copy the AI’s whole answer, with lines such as “letters: warm”.' }
  const text = ['Style read.', pale && 'The color was too pale to read on paper, so it is darker here.', odd.length > 0 && `Not understood, so left as it was: ${odd.join(', ')}.`, 'Change anything you like, then save.']
  return { found, name, text: text.filter(Boolean).join(' ') }
}
