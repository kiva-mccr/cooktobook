// Purpose: suggests what to use instead of an ingredient, in the amount that a
// line asks for. Shown only while someone adds a swap.
//
// Our own, because no free, maintained list of swaps with modern amounts was
// found (December 2026).
//
// Rules and pitfalls:
// - Every row is one figure from the source it names, checked against the text
//   of its page (all of them on 2026-12-26). Do not add one from memory, and do not copy a source's whole table.
// - Names are matched whole. "Buttermilk pancake mix" is not buttermilk.
// - No suggestion is better than a wrong one: none for a line that was not read
//   with certainty, or when no spoon comes near the amount.
// - They are for cooking and baking, so a drink gets none.
import pluralize from 'pluralize'
import { doubtsOf } from './check.js'
import { allUnits, parseLine } from './parse-line.js'
import { readRow } from './recipe.js'
import { formatNumber, measure } from './scale.js'
import { millilitres } from './weigh.js'

// https://www.kingarthurbaking.com/blog/2019/01/28/how-to-substitute-for-buttermilk/
const arthur = 'King Arthur Baking'
// https://www.ndsu.edu/agriculture/extension/publications/ingredient-substitutions
const dakota = 'North Dakota State University'
// https://extension.colostate.edu/resource/ingredient-substitutions
const colorado = 'Colorado State University'

// What it replaces, what to use, whose figure it is, and what else to know.
export const table = [
  ['1 cup buttermilk', ['1 cup milk', '1 tbsp lemon juice'], arthur, 'let it stand 10 to 15 minutes first'],
  ['1 cup buttermilk', ['1 cup plain yogurt'], dakota],
  ['1 cup plain yogurt', ['1 cup sour cream'], dakota],
  ['1 cup sour cream', ['1 cup plain yogurt'], dakota, 'when cooking, add 1 tbsp cornstarch per cup so it does not separate'],
  ['1 cup milk', ['1/2 cup evaporated milk', '1/2 cup water'], dakota],
  ['1 cup half-and-half', ['7/8 cup milk', '1 1/2 tbsp butter'], colorado],
  ['1 cup half-and-half', ['1 cup evaporated milk'], dakota],
  ['1 cup heavy cream', ['3/4 cup milk', '1/3 cup butter'], dakota, 'for cooking and baking, does not whip'],
  ['1 cup butter', ['1 cup margarine'], dakota],
  ['1 egg', ['2 egg whites'], dakota],
  ['1 cup mayonnaise', ['1 cup plain yogurt'], dakota, 'for salads and dressings'],
  ['1 tsp baking powder', ['1/4 tsp baking soda', '1/2 tsp cream of tartar', '1/4 tsp cornstarch'], colorado],
  ['1 cup self-rising flour', ['1 cup all-purpose flour', '1 1/4 tsp baking powder', '1/4 tsp salt'], colorado],
  ['1 cup cake flour', ['7/8 cup all-purpose flour'], colorado],
  ['1 tbsp cornstarch', ['2 tbsp all-purpose flour'], dakota, 'for thickening'],
  ['1 cup brown sugar', ['1 cup sugar', '1/4 cup molasses'], dakota],
  ['1 cup corn syrup', ['1 cup honey'], dakota],
  ['1 oz unsweetened chocolate', ['3 tbsp cocoa powder', '1 tbsp butter'], dakota],
  ['1 tsp allspice', ['1/2 tsp cinnamon', '1/2 tsp ground cloves'], dakota],
  ['1 tsp pumpkin pie spice', ['1/2 tsp cinnamon', '1/4 tsp ground ginger', '1/8 tsp allspice', '1/8 tsp nutmeg'], dakota],
  ['1 tsp apple pie spice', ['1/2 tsp cinnamon', '1/4 tsp nutmeg', '1/8 tsp cardamom'], dakota],
  ['1 tsp dry mustard', ['1 tbsp prepared mustard'], dakota],
  ['1 clove garlic', ['1/8 tsp garlic powder'], dakota, 'for small cloves'],
  ['1 tsp lemon juice', ['1/2 tsp vinegar'], dakota],
  ['1 cup tomato juice', ['1/2 cup tomato sauce', '1/2 cup water'], dakota],
  ['2 cups tomato sauce', ['3/4 cup tomato paste', '1 cup water'], colorado],
  ['1 cup ketchup', ['1 cup tomato sauce', '1/2 cup sugar', '2 tbsp vinegar'], dakota, 'for cooking'],
]

// The same thing by another name.
const alike = {
  butter: ['unsalted butter', 'salted butter'],
  milk: ['whole milk'],
  egg: ['large egg', 'whole egg'],
  'heavy cream': ['heavy whipping cream'],
  'half-and-half': ['half and half', 'half & half'],
  'brown sugar': ['light brown sugar', 'dark brown sugar', 'packed brown sugar'],
  'corn syrup': ['light corn syrup'],
  'plain yogurt': ['yogurt', 'plain whole milk yogurt'],
  allspice: ['ground allspice'],
  'dry mustard': ['mustard powder', 'ground mustard'],
  garlic: ['garlic clove'],
  'lemon juice': ['fresh lemon juice', 'freshly squeezed lemon juice'],
  ketchup: ['catsup'],
}
const plain = (name) => pluralize.singular(name.trim().toLowerCase())
const nameOf = (line) => {
  const said = plain(line.ingredient)
  return Object.keys(alike).find((name) => alike[name].some((other) => plain(other) === said)) ?? said
}

const spoons = ['cup', 'tablespoon', 'teaspoon']
const isVolume = ({ unit, size }) => !size && allUnits[unit]?.type === 'volume'

// How many times the amount in `base` the line asks for, or null.
function timesOf(line, base, measures) {
  if (isVolume(line) && isVolume(base)) return millilitres(line.quantity, line.unit, measures) / millilitres(base.quantity, base.unit, measures)
  if (line.grams !== null && base.grams !== null) return line.grams / base.grams
  const [unit, wanted] = [line, base].map((row) => (row.unit === 'clove' ? null : row.unit))
  return !line.size && unit === null && wanted === null ? line.quantity / base.quantity : null
}

function amountOf(text, times, measures) {
  const { quantity, unit, ingredient } = parseLine(text)
  const n = quantity * times
  if (!spoons.includes(unit)) return Number.isInteger(n) ? `${formatNumber(n)} ${n > 1 ? pluralize(ingredient) : pluralize.singular(ingredient)}` : null
  const found = measure(n, unit, measures)
  return found && !found.rough ? `${found.text} ${ingredient}` : null
}

/** Swaps for a saved ingredient row: [{ parts: ["2 cups milk", …], source, tip }]. `tip` may be empty. */
export function suggestSwaps(line, { measures = 'us', drink = false } = {}) {
  if (drink || !(line.quantity > 0) || line.quantityMax !== null || line.swap || doubtsOf(line).length) return []
  const name = nameOf(line)
  return table.flatMap(([of, use, source, tip = '']) => {
    const base = readRow({ original: of }, { measures, drink })
    if (nameOf(base) !== name) return []
    const times = timesOf(line, base, measures)
    const parts = times ? use.map((text) => amountOf(text, times, measures)) : [null]
    return parts.includes(null) ? [] : [{ parts, source, tip }]
  })
}
