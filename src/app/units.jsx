// Purpose: which units a person reads and prints in. Kept on the device.
//
// Rules and pitfalls:
// - This is about the person, so it is not saved with a recipe or a copy.
// - A book can have its own units (see book.jsx). Until then it follows these.
import { usualUnits } from '../book/pages.js'
import { Choice } from './choice.jsx'
import { recall, remember } from './remember.js'

const names = {
  food: { cups: 'Cups and spoons', grams: 'Grams', both: 'Both' },
  drink: { oz: 'Ounces', ml: 'Millilitres', both: 'Both' },
}

export function myUnits() {
  const saved = recall('units') ?? {}
  return Object.fromEntries(Object.keys(names).map((kind) => [kind, Object.hasOwn(names[kind], saved[kind]) ? saved[kind] : usualUnits[kind]]))
}
export const keepUnits = (units) => remember('units', units)

/** A row of buttons for each of `kinds`: 'food', 'drink'. */
export const UnitChoice = ({ kinds, units, onChange, children }) =>
  kinds.map((kind, i) => {
    const label = kind === 'food' ? 'Show food in' : 'Show drinks in'
    return (
      <div class="field" key={kind}>
        {label}
        <Choice label={label} options={names[kind]} value={units[kind]} onChange={(unit) => onChange({ ...units, [kind]: unit })} />
        {i === kinds.length - 1 && children}
      </div>
    )
  })
