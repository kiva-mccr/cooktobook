// Purpose: ounces and millilitres for drinks. No weights here: a millilitre is a
// millilitre whatever is in the bottle.
//
// Rules and pitfalls:
// - An ounce is 30 ml and a US cup 240 ml, as bars and jiggers count. Exactly it
//   is 29.57. Do not use this for food.
// - Spoons, barspoons, dashes and parts are not here: they print as typed.
const inMl = { ounce: 30, 'fluid ounce': 30, milliliter: 1, centiliter: 10, deciliter: 100, liter: 1000, gill: 120, 'half pint': 240, pint: 480, quart: 960, 'half gallon': 1920, gallon: 3840 }
const cup = { us: 240, metric: 250, australian: 250 }
const metric = ['milliliter', 'centiliter', 'deciliter', 'liter']

export const isPourUnit = (unit) => unit === 'cup' || Object.hasOwn(inMl, unit)
export const isMetricPour = (unit) => metric.includes(unit)
export const toMl = (quantity, unit, measures = 'us') => quantity * (unit === 'cup' ? cup[measures] : inMl[unit])

/** Whole millilitres, or halves for the marks on a jigger: "22.5 ml". */
export const formatMl = (ml) => `${ml < 100 ? Math.max(0.5, Math.round(ml * 2) / 2) : Math.round(ml)} ml`

const signs = [[0, ''], [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'], [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞'], [1, '']]
// The usual jigger marks win from eighths that are hardly closer.
const usual = [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1]
/** 45 ml is "1½ oz". What no fraction comes near is "0.17 oz". */
export function formatOz(ml) {
  const oz = ml / 30
  const whole = Math.floor(oz + 1e-9)
  const off = ([part]) => Math.abs(whole + part - oz) / oz
  const near = (list, limit) => list.filter((sign) => whole + sign[0] > 0 && off(sign) <= limit).sort((a, b) => off(a) - off(b))[0]
  const found = near(signs, 0.002) ?? near(signs.filter(([part]) => usual.includes(part)), 0.03) ?? near(signs, 0.05)
  if (!found) return `${Number(oz.toPrecision(2))} oz`
  return `${found[0] === 1 ? whole + 1 : whole || ''}${found[1]} oz`
}
