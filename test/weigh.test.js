// Purpose: checks weights, the table behind them, and above all that unclear
// lines get no weight.
import { expect, test } from 'vitest'
import { parseLine } from '../src/engine/parse-line.js'
import { entryName, formatGrams, formatOunces, formatWeight, weigh } from '../src/engine/weigh.js'
import table from '../src/engine/weights.json' with { type: 'json' }

const grams = (line, options) => {
  const { grams, gramsMax } = weigh(parseLine(line), options)
  return grams === null
    ? null
    : [grams, gramsMax]
        .filter((n) => n !== null)
        .map(formatGrams)
        .join('–')
}

test.each([
  ['2 cups flour', '240 g'],
  ['½ cup butter, melted', '113 g'],
  ['2 sticks butter', '226 g'],
  ['1 cup packed brown sugar', '213 g'],
  ['1 packed cup dark brown sugar', '213 g'],
  ['1 cup milk', '244 g'],
  ['1 cup (warm) milk', '244 g'],
  ['1 pound (500 g) flour', '500 g'],
  ['1 cup (not too finely chopped) walnuts', '113 g'],
  ['1 000 g flour', '1000 g'],
  ['one pound four ounces flour', '567 g'],
  ['1 pound carrots, about two and one-half cups', '454 g'],
  ['1 packed cup plus 1 packed tablespoon brown sugar', '226 g'],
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
  ['1 cup crème fraîche', '226 g'],
  // Found by the review of pull request 3.
  ['1 t. baking soda', '6 g'],
  ['1 T. honey', '21 g'],
  ['2 sticks (4 oz each) butter', '226 g'],
  ['2 sticks (1 cup) butter', '226 g'],
  ['4 fillets (6 oz each) salmon', '680 g'],
  ['3 cups (125 g each) flour', '375 g'],
  ['2 x 400g tins tomatoes', '800 g'],
  ['1 cup sugar, powdered', '113 g'],
  ['1 cup cream, sour', '227 g'],
  ['1 cup flour, all-purpose', '120 g'],
  ['1 cup (cooked) rice', '158 g'],
  ['1 cup (sliced) almonds', '86 g'],
  ['1 cup (packed) brown sugar', '213 g'],
  ['2 cups flour (300g)', '300 g'],
  ['75g/2½oz caster sugar', '75 g'],
  ['one half cup sugar', '99 g'],
  ['1 litre milk', '1031 g'],
  ['1 1/4 pounds canned beans', '567 g'],
  ['1/2 cup (one stick) unsalted butter', '113 g'],
  ['1 cup milk, scalded', '244 g'],
  ['3. c. sugar', '594 g'],
  ['honey (½ c)', '170 g'],
  ['1 cup sugar - powdered', '113 g'],
  ['1 tbsp mustard, dry', '6 g'],
  ['1 tsp mustard - dry', '2 g'],
  // Short names, by the spoon.
  ['1/2 tsp pepper', '1.2 g'],
  ['1 tsp oregano, or to taste', '1 g'],
  ['1 T yeast', '9 g'],
  ['1 cup chopped nuts (optional)', '113 g'],
  ['1 tsp cumin', '2.1 g'],
  ['pepper (1 t)', '2.3 g'],
  ['1 cup spinach, washed and dried', '30 g'],
  // The same food, sliced or chopped, garlic and ginger fresh or not.
  ['1 cup green onions, thinly sliced', '64 g'],
  ['1 cup chopped green onions', '100 g'],
  ['2 tbsp minced garlic', '28 g'],
  ['1 tsp ginger, minced', '2 g'],
  ['1 tsp ginger', '1.8 g'],
  ['2 tbsp chopped basil', '5.3 g'],
  ['2 tbsp basil', '4.2 g'],
  ['1 cup cool water', '237 g'],
  ['Flour, 2 cups (250 g)', '250 g'],
  // Common gaps, filled 2026-12-26.
  ['1 cup cornmeal', '156 g'],
  ['1 cup cornmeal, stone-ground', '138 g'],
  ['1 cup arborio rice', '200 g'],
  ['1 cup cooked wild rice', '164 g'],
  ['1 cup basmati rice', '198 g'],
  ['2 tbsp rice vinegar', '30 g'],
  ['1 tbsp fish sauce', '18 g'],
  ['2 tbsp chopped fresh chives', '5.3 g'],
  ['1 cup rice, rinsed in cold water', '198 g'],
  ['2 cups cooked rice, cold', '316 g'],
  ['1 tsp fresh thyme leaves', '0.8 g'],
  ['1 tbsp fresh rosemary, chopped', '1.7 g'],
  ['1 cup peeled and diced cucumber', '133 g'],
  ['1 cup zucchini, thinly sliced', '113 g'],
])('%s weighs %s', (line, expected) => expect(grams(line)).toBe(expected))

test('chopped before and after the ingredient are different amounts', () => {
  expect(weigh(parseLine('1 cup chopped walnuts'))).toMatchObject({ match: 'walnuts, chopped', grams: expect.closeTo(113, 1) })
  expect(weigh(parseLine('1 cup walnuts, chopped'))).toMatchObject({ match: 'walnuts', grams: expect.closeTo(128, 1) })
})

test.each([
  ['1 tsp salt', 'which salt?'],
  ['1/4 teaspoon plus a pinch kosher salt', 'which salt?'],
  ['0 cups flour', 'no amount'],
  ['0 g flour', 'no amount'],
  ['1 pound/4 ounces flour', 'two amounts'],
  ['1 cup (not packed) brown sugar', 'no figure for this preparation'],
  ['1 cup brown sugar, not firmly packed', 'no figure for this preparation'],
  ['1 cup (not cooked) rice', 'no figure for this preparation'],
  ['0 to 1 cup water', 'inexact measure'],
  ['one pound half an ounce flour', 'two amounts'],
  ['one pound sixteen ounces flour', 'two amounts'],
  ['1 pound sugar, plus four ounces', 'two amounts'],
  ['1 pound four ounce steaks', 'two amounts'],
  ['one pound and an ounce flour', 'two amounts'],
  ['one pound, four ounces flour', 'two amounts'],
  ['one pound four to six ounces flour', 'two amounts'],
  ['1 cup sugar, less one tablespoon', 'two amounts'],
  ['1 cup sugar (plus two tablespoons)', 'two amounts'],
  ['1 cup flour, two cups milk', 'two amounts'],
  ['4 cups flour, 1 000 g', 'two amounts'],
  ['1 to 2 000 g flour', 'two readings of the number'],
  ['1 cup (barely packed) brown sugar', 'no figure for this preparation'],
  ['1 cup (fresh) currants', 'no figure for this preparation'],
  ['1 tsp kosher salt', 'which salt?'],
  ['1 cup sifted flour', 'no figure for this preparation'],
  ['1 cup loosely packed brown sugar', 'no figure for this preparation'],
  ['1 loosely packed cup brown sugar', 'no figure for this preparation'],
  ['1 cup dates, chopped', 'no figure for this preparation'],
  ['1 cup flour tortillas', 'not in the table'],
  ['1/2 cup honey or maple syrup', 'a choice of ingredients'],
  ['1 heaping cup flour', 'inexact measure'],
  ['8 ounces milk', 'ounces or fluid ounces?'],
  ['2 ounces limoncello liqueur', 'ounces or fluid ounces?'],
  ['2 cans (28 ounces) tomatoes', 'each or in total'],
  ['1 stick cinnamon', 'not in the table'],
  // Found by the review of pull request 3.
  ['2-14 oz cans tomatoes', 'two readings of the number'],
  ['1-8 oz pkg cream cheese', 'two readings of the number'],
  ['2 1/4 oz packages yeast', 'two readings of the number'],
  ['11/2 cups sugar', 'two readings of the number'],
  ['2 tsp coffee (instant)', 'no figure for this kind'],
  ['1 cup brown sugar, loosely packed', 'no figure for this preparation'],
  ['1 cup brown sugar, not packed', 'no figure for this preparation'],
  ['1 cup rice (cooked)', 'no figure for this preparation'],
  ['1 cup (lightly packed) brown sugar', 'no figure for this preparation'],
  ['1 cup flour, minus 2 tbsp', 'two amounts'],
  ['1 cup butter, softened, plus 2 tbsp', 'two amounts'],
  ['1 cup flour, 1/2 cup sugar', 'two amounts'],
  ['1 cup flour, heaping', 'inexact measure'],
  ['1 cup fresh currants', 'not in the table'],
  ['butter, light brown sugar (1 cup)', 'more than one ingredient'],
  ['milk (8 oz)', 'ounces or fluid ounces?'],
  ['1 cup basil', 'no figure for this preparation'],
  ['1 tbsp fresh oregano', 'not in the table'],
  ['1 tbsp oregano, chopped', 'not in the table'],
  ['1 tbsp thyme leaves', 'not in the table'],
  ['1 tbsp chopped rosemary', 'not in the table'],
  ['1 tsp pepper, crushed', 'not in the table'],
  ['1/4 cup ginger', 'no figure for this preparation'],
  ['1 cup chopped nuts (I use almonds)', 'no figure for this kind'],
  // Found by the review of pull request 9.
  ['1 tbsp basil, optional, fresh', 'no figure for this preparation'],
  ['1 tbsp thyme from 6 sprigs', 'not in the table'],
  ['1 tbsp (from 6 sprigs) thyme', 'not in the table'],
  ['1 cup chopped nuts such as pine nuts', 'no figure for this kind'],
  ['1 cup chopped nuts, for topping, like pistachios', 'no figure for this kind'],
  ['1 cup peaches, dried and chopped', 'no figure for this kind'],
  ['1/2 cup orange peel, candied and diced', 'no figure for this kind'],
  ['1/4 cup shallots, sliced and fried', 'no figure for this kind'],
  ['1/4 cup dill weed, minced', 'not in the table'],
  ['1 cup cilantro, packed', 'no figure for this preparation'],
  ['1 cup nuts', 'no figure for this preparation'],
  ['1 cup nuts, chopped', 'no figure for this preparation'],
  ['1 tbsp garlic', 'no figure for this preparation'],
  ['12 oz cola', 'ounces or fluid ounces?'],
  // Beside the gaps filled 2026-12-26.
  ['1 tbsp dried chives', 'not in the table'],
  ['1 cup coarse cornmeal', 'not in the table'],
  ['1 cup cornmeal (medium grind)', 'no figure for this kind'],
  ['1 cup arborio rice, cooked', 'no figure for this preparation'],
  ['2 tbsp seasoned rice vinegar', 'not in the table'],
  ['1 tbsp rosemary leaves', 'not in the table'],
  ['2 tbsp fresh thyme or 2 tsp dried', 'no figure for this kind'],
  ['1 tbsp ground peppercorns', 'not in the table'],
  ['1 cup chickpeas', 'no figure for this preparation'],
  ['2 ounces applejack', 'ounces or fluid ounces?'],
  // Found by the review of these.
  ['4 cups cold jasmine rice', 'no figure for this preparation'],
  ['4 cups hot rice', 'no figure for this preparation'],
  ['2 cups jasmine rice, chilled overnight', 'no figure for this preparation'],
  ['2 cups cooked rice, basmati', 'no figure for this preparation'],
  ['2 cups rice, jasmine, cooked', 'no figure for this preparation'],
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
  expect(grams('1 pint milk', { measures: 'metric' })).toBe(null)
  expect(grams('1 pint/568ml milk', { measures: 'metric' })).toBe('586 g')
  expect(grams('1 tbsp plus 1 tsp sugar', { measures: 'australian' })).toBe(null)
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
    expect(['King Arthur', 'USDA', 'Morton'], entryName(entry)).toContain(entry.source)
    if (entry.source === 'USDA') expect(entry.fdcId, entryName(entry)).toBeGreaterThan(0)
    // Between the lightest leaves and the heaviest syrup.
    const perCup = weigh(parseLine('1 cup x'), { pick: entryName(entry) }).grams
    expect(perCup, entryName(entry)).toBeGreaterThan(15)
    expect(perCup, entryName(entry)).toBeLessThan(360)
    for (const name of entry.names) {
      for (const prep of entry.prep ?? ['']) {
        expect(weigh(parseLine(`1 cup ${prep} ${name}`)).match, `${prep} ${name}`).toBe(entryName(entry))
      }
    }
    for (const name of entry.short ?? []) expect(weigh(parseLine(`1 tsp ${name}`)).match, name).toBe(entryName(entry))
  }
})

test('a pound cake is a cake, not a pound', () => {
  for (const line of ['1 pound cake', '2 pound cakes, sliced', '1/2 Pound Cake (store-bought)', 'a pound cake', '1 pound cake mix']) {
    expect(parseLine(line).unit, line).toBe(null)
    expect(weigh(parseLine(line)).grams, line).toBe(null)
  }
  for (const line of ['1 pound cake flour', '1 lb cake', '1 pound cake crumbs', '1 pound pound cake'])
    expect(grams(line), line).toBe('454 g')
})

test('less usual units', () => {
  const lines = {
    '2# flour': '907 g',
    '1 1/2 pounds bulb fennel': '680 g',
    '8 fl. oz. milk': '244 g',
    '1 gill milk': '122 g',
    '1 half-pint milk': '244 g',
    '500 cc water': '501 g',
    '1 cl rum': '9.4 g',
    '1 dessertspoon sugar': '8.3 g',
    '1 square (1 ounce) bitter chocolate': '28 g',
  }
  for (const [line, weight] of Object.entries(lines)) expect(grams(line), line).toBe(weight)
  expect(grams('1 dessertspoon sugar', { measures: 'metric' })).toBe('8.4 g')
  expect(weigh(parseLine('1 gill milk'), { measures: 'metric' }).status).toBe('flagged')
  // Their size varies, so there is no weight.
  for (const line of [
    '3 squares unsweetened chocolate',
    '1 knob butter',
    '1 teacup sugar',
    '2 pats butter',
    '1 #10 can tomatoes',
    '10# can tomatoes',
    '1 lb 31/40# shrimp',
    'a kilo and a half of flour',
    'a pound and a half of flour',
    '1 kilo and half of flour',
    '16/20# scallops',
    '10# large can tomatoes',
  ])
    expect(weigh(parseLine(line)).grams, line).toBe(null)
  expect(grams('1 teacup (150 ml) milk')).toBe('155 g')
  // A drizzle for serving says nothing against the spoons.
  expect(grams('2 tablespoons olive oil, plus a drizzle for serving')).toBe('27 g')
})

test('ounces', () => {
  expect([28.35, 120, 453.6, 450, 452.9, 488, 1000, 907.2].map(formatOunces)).toEqual([
    '1 oz',
    '4.2 oz',
    '1 lb',
    '15.9 oz',
    '1 lb',
    '1 lb 1.2 oz',
    '2 lb 3 oz',
    '2 lb',
  ])
  expect([
    formatWeight(120, 180, 'oz'),
    formatWeight(400, 500, 'oz'),
    formatWeight(8, null, 'oz'),
    formatWeight(8, 20, 'oz'),
    formatWeight(120, 180),
    formatWeight(120, 120),
  ]).toEqual(['4.2–6.3 oz', '14.1 oz – 1 lb 1.6 oz', null, '0.3–0.7 oz', '120–180 g', '120 g'])
})

test.each(['🌶️ 1 tsp pepper', '1 tsp pepper 🌶️', '1 tsp 🌶️ pepper'])('an emoji does not stop the weight: %s', (line) => {
  expect(weigh(parseLine(line)).grams).toBe(weigh(parseLine('1 tsp pepper')).grams)
  expect(weigh(parseLine(line)).grams).toBeGreaterThan(0)
})
