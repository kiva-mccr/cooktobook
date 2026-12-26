// Purpose: which units a person reads and prints in. Kept on the device.
//
// Rules and pitfalls:
// - This is about the person, so it is not saved with a recipe or a copy.
// - Ounces are only for reading and printing. Checking a weight is always in grams,
//   because that is what is saved.
// - `oven` is only stored when it is not "as written", like `weight` for grams:
//   otherwise every sheet of a binder would count as changed.
// - A book can have its own units (see book.jsx). Until then it follows these.
import { usualUnits } from '../book/pages.js'
import { Choice } from './choice.jsx'
import { recall, remember } from './remember.js'

const names = {
  food: { cups: 'Cups and spoons', grams: 'Weights', both: 'Both' },
  weight: { g: 'Grams', oz: 'Ounces' },
  drink: { oz: 'Ounces', ml: 'Millilitres', both: 'Both' },
  oven: { typed: 'As written', metric: '°C and cm', both: 'Both' },
}

const withWeight = ({ weight: _, ...units }, weight) => (weight === 'oz' ? { ...units, weight } : units)
const withOven = ({ oven: _, ...units }, oven) => (oven && oven !== 'typed' && Object.hasOwn(names.oven, oven) ? { ...units, oven } : units)
export function myUnits() {
  const saved = recall('units') ?? {}
  const usual = Object.fromEntries(Object.keys(usualUnits).map((kind) => [kind, Object.hasOwn(names[kind], saved[kind]) ? saved[kind] : usualUnits[kind]]))
  return withOven(withWeight(usual, saved.weight), saved.oven)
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
        {kind === 'food' && units.food !== 'cups' && (
          <>
            Weights in
            <Choice label="Weights in" options={names.weight} value={units.weight ?? 'g'} onChange={(weight) => onChange(withWeight(units, weight))} />
          </>
        )}
        {kind === 'food' && (
          <>
            Oven and pans in
            <Choice label="Oven and pans in" options={names.oven} value={units.oven ?? 'typed'} onChange={(oven) => onChange(withOven(units, oven))} />
          </>
        )}
        {i === kinds.length - 1 && children}
      </div>
    )
  })
