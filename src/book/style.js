// Purpose: the styles a book can be printed in: the two that come with the app,
// and those people make themselves.
//
// Rules and pitfalls:
// - A style is a name ("editorial"), or an object for one that somebody made.
//   Such an object is saved on devices, in backups and in binders. So never
//   rename a value; a new part must be optional.
// - `settingsOf` turns either into the settings book.typ reads. Lettering is one
//   file in src/book/styles, with sizes in points; the other choices change a few
//   of its settings.
// - A font of someone's own is named by the hashes of its files (own-fonts.js).
//   `family` is what Typst calls it, `name` is what people see.
// - Typst goes by the family name, so an added font takes the place of files of
//   ours with the same one. IBM Plex Sans, which is in every style, cannot be added.
// - The color must be dark enough to read on paper: pass it through `readable`.
import * as v from 'valibot'
import kitchenLegible from './styles/kitchen-legible.json'
import editorial from './styles/editorial.json'
import old from './styles/old.json'
import sturdy from './styles/sturdy.json'
import typed from './styles/typed.json'
import warm from './styles/warm.json'

// `weight` is what food is weighed in, and missing for grams. `oven` is for
// temperatures and sizes, and missing for as written.
export const usualUnits = { food: 'both', drink: 'both' }
export const Units = v.strictObject({ food: v.picklist(['cups', 'grams', 'both']), drink: v.picklist(['oz', 'ml', 'both']), weight: v.optional(v.picklist(['oz'])), oven: v.optional(v.picklist(['metric', 'both'])) })

const letters = { clear: kitchenLegible, classic: editorial, sturdy, old, warm, typed }
const sizes = { small: -1, medium: 0, large: 1.5 }
const ready = { 'kitchen-legible': kitchenLegible, editorial }

/** The styles that come with the app, and the one a book has until another is chosen. */
export const readyStyles = { 'kitchen-legible': 'Kitchen legible', editorial: 'Editorial' }
export const usualStyle = 'kitchen-legible'

const filled = v.pipe(v.string(), v.nonEmpty())
const hash = v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/))
export const OwnStyle = v.strictObject({
  id: filled,
  name: filled,
  changed: v.pipe(v.string(), v.isoTimestamp()),
  letters: v.picklist(Object.keys(letters)),
  size: v.picklist(Object.keys(sizes)),
  title: v.picklist(['left', 'centered']),
  steps: v.picklist(['circles', 'plain']),
  weights: v.picklist(['bold', 'brackets']),
  color: v.pipe(v.string(), v.regex(/^#[0-9a-f]{6}$/)),
  units: Units,
  font: v.optional(v.strictObject({ name: filled, family: filled, files: v.pipe(v.array(hash), v.minLength(1)), for: v.picklist(['titles', 'all']) })),
})
export const Style = v.union([v.picklist(Object.keys(ready)), OwnStyle])

export const black = '#1a1a1a'
const plain = (name) => name.trim().toLowerCase()
/** This name, or with a number when a style that comes with the app or one of `names` has it. */
export function freeName(name, names) {
  const taken = [...Object.values(readyStyles), ...names].map(plain)
  let free = name
  for (let n = 2; taken.includes(plain(free)); n++) free = `${name} ${n}`
  return free
}

/** The choices that come closest to a style that comes with the app. */
export const choicesOf = {
  'kitchen-legible': { letters: 'clear', size: 'medium', title: 'left', steps: 'circles', weights: 'bold', color: black },
  editorial: { letters: 'classic', size: 'medium', title: 'left', steps: 'plain', weights: 'brackets', color: black },
}

/** What book.typ needs to know, with the font files to load. */
export function settingsOf(style) {
  const plain = { color: null, centered: false }
  if (typeof style === 'string') return { ...plain, ...ready[style], titleFont: ready[style].body }
  const base = letters[style.letters]
  const more = sizes[style.size]
  const { family, files = [], for: where } = style.font ?? {}
  return {
    ...base,
    files: [...base.files.filter((name) => !family || !name.startsWith(`${family.replaceAll(' ', '')}-`)), ...files],
    titleFont: family ?? base.body,
    ...(where === 'all' && { body: family, label: family }),
    size: base.size + more,
    noteSize: base.noteSize + more,
    stripSize: base.stripSize + more / 2,
    grams: style.weights,
    steps: style.steps,
    centered: style.title === 'centered',
    color: style.color === black ? null : style.color,
  }
}

const parts = (color) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
// How much a color stands out from white, from 1 to 21. The formula is WCAG's.
function contrast(color) {
  const [r, g, b] = parts(color).map((n) => n / 255).map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4))
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05)
}
/** The color itself, or darker until it can be read on white paper. */
export function readable(color) {
  let dark = color.toLowerCase()
  while (contrast(dark) < 4.5) dark = `#${parts(dark).map((n) => Math.floor(n * 0.94).toString(16).padStart(2, '0')).join('')}`
  return dark
}
