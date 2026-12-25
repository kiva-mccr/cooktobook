// Purpose: checks weights, the table behind them, and above all that unclear
// lines get no weight.
import { expect, test } from 'vitest'
import { parseLine } from '../src/engine/parse-line.js'
import { entryName, formatGrams, weigh } from '../src/engine/weigh.js'
import table from '../src/engine/weights.json' with { type: 'json' }

const grams = (line, options) => {
  const { grams, gramsMax } = weigh(parseLine(line), options)
  return grams === null ? null : [grams, gramsMax].filter((n) => n !== null).map(formatGrams).join('–')
}

test.each([
  ['2 cups flour', '240 g'],
  ['½ cup butter, melted', '113 g'],
  ['2 sticks butter', '226 g'],
  ['1 cup packed brown sugar', '213 g'],
  ['1 packed cup dark brown sugar', '213 g'],
  ['1 cup milk', '244 g'],
  ['1 cup plus 2 tbsp milk', '275 g'],
  ['1 tablespoon honey', '21 g'],
  ['1/2 to 3/4 cup sugar', '99 g–149 g'],
  ['¼ teaspoon baking soda', '1.5 g'],
  ['1 tsp vanilla', '4.2 g'],
  ['8 oz cream cheese', '227 g'],
  ['2 lb 3 oz beef', '992 g'],
  ['2 (8 oz) packages cream cheese', '454 g'],
  ['1 750-ml bottle red wine', '746 g'],
  ['200 g chocolate', '200 g'],
  ['1 cup (125 g) flour', '125 g'],
  ['1 cup cheddar, grated', '113 g'],
  ['1 cup crème fraîche', null],
])('%s weighs %s', (line, expected) => expect(grams(line)).toBe(expected))

test('chopped before and after the ingredient are different amounts', () => {
  expect(weigh(parseLine('1 cup chopped walnuts'))).toMatchObject({ match: 'walnuts, chopped', grams: expect.closeTo(113, 1) })
  expect(weigh(parseLine('1 cup walnuts, chopped'))).toMatchObject({ match: 'walnuts', grams: expect.closeTo(128, 1) })
})

test.each([
  ['1 tsp salt', 'which salt?'],
  ['1 tsp kosher salt', 'which salt?'],
  ['1 cup sifted flour', 'no figure for this preparation'],
  ['1 cup loosely packed brown sugar', 'no figure for this preparation'],
  ['1 loosely packed cup brown sugar', 'no figure for this preparation'],
  ['1 cup dates, chopped', 'no figure for this preparation'],
  ['1 cup cornmeal', 'not in the table'],
  ['1 cup flour tortillas', 'not in the table'],
  ['1/2 cup butter or margarine', 'a choice of ingredients'],
  ['1 heaping cup flour', 'inexact measure'],
  ['8 ounces milk', 'ounces or fluid ounces?'],
  ['2 ounces limoncello liqueur', 'ounces or fluid ounces?'],
  ['2 cans (28 ounces) tomatoes', 'each or in total'],
  ['1 stick cinnamon', 'not in the table'],
])('%s is flagged: %s', (line, reason) => {
  expect(weigh(parseLine(line))).toMatchObject({ status: 'flagged', reason, grams: null })
})

test.each([
  ['2 eggs', 'counted'],
  ['3 cloves garlic', 'counted'],
  ['a pinch of salt', 'too vague to weigh'],
  ['salt to taste', 'no amount'],
  ['For the dough:', 'heading'],
])('%s is skipped: %s', (line, reason) => {
  expect(weigh(parseLine(line))).toMatchObject({ status: 'skipped', reason, grams: null })
})

test('the measure system changes the cup and the spoon', () => {
  expect(grams('1 cup flour', { measures: 'metric' })).toBe('127 g')
  expect(grams('1 tablespoon honey', { measures: 'australian' })).toBe('29 g')
  expect(grams('1 stick butter', { measures: 'metric' })).toBe('113 g')
})

test("the user's own figures and picks win", () => {
  const extra = [{ names: ['teff flour'], grams: 150, amount: 1, unit: 'cup', source: 'me', fdcId: null }]
  expect(grams('2 cups teff flour', { extra })).toBe('300 g')
  expect(grams("1 cup Grandma's flour", { pick: 'all-purpose flour' })).toBe('120 g')
})

test('every table entry is complete, sensible and found by its own name', () => {
  const names = table.map(entryName)
  expect(new Set(names).size).toBe(names.length)
  expect(table.length).toBeGreaterThanOrEqual(150)
  for (const entry of table) {
    expect(['King Arthur', 'USDA'], entryName(entry)).toContain(entry.source)
    if (entry.source === 'USDA') expect(entry.fdcId, entryName(entry)).toBeGreaterThan(0)
    // Between the lightest leaves and the heaviest syrup.
    const perCup = weigh(parseLine('1 cup x'), { pick: entryName(entry) }).grams
    expect(perCup, entryName(entry)).toBeGreaterThan(25)
    expect(perCup, entryName(entry)).toBeLessThan(360)
    for (const name of entry.names) {
      for (const prep of entry.prep ?? ['']) {
        expect(weigh(parseLine(`1 cup ${prep} ${name}`)).match, `${prep} ${name}`).toBe(entryName(entry))
      }
    }
  }
})
