// Purpose: checks how temperatures and sizes are read, and what °C and
// centimeters they become. "|" stands for the signs around what was worked out.
import { expect, test } from 'vitest'
import { bookPages } from '../src/book/pages.js'
import { from, scaleOf, to, withMetric } from '../src/engine/metric.js'
import { sampleBook } from './data/sample-book.js'

const shown = (text, show, scale = 'F') => withMetric(text, show, scale).replaceAll(from, '|').replaceAll(to, '|')

test.each([
  ['Preheat oven to 350.', 'Preheat oven to 350°F.'],
  ['Bake at 350 degrees until done.', 'Bake at 350°F until done.'],
  ['Heat to 350 degrees Fahrenheit.', 'Heat to 350°F.'],
  ['Bake 30 minutes at 350F.', 'Bake 30 minutes at 350°F.'],
  ['Bake at 350° for 1 hour.', 'Bake at 350°F for 1 hour.'],
  ['Bake in a 375 oven.', 'Bake in a 375°F oven.'],
  ['Bake at 325-350.', 'Bake at 325-350°F.'],
  ['Bake at 180 C.', 'Bake at 180°C.'],
  ['Bake at 350° - 45 min.', 'Bake at 350°F - 45 min.'],
  ['Bake at 350 degrees.', 'Bake at 350°F.'],
  ['350 DEGREES F', '350°F'],
  ['Bake 350 for 30 min.', 'Bake 350°F for 30 min.'],
  ['Bake at 180° (350° F).', 'Bake at 180°C (350°F).'],
  ['Bake at 180C/160C fan/350F/gas 4.', 'Bake at 180°C/160°C fan/350°F/gas 4.'],
  ['Bake at 350°F/180°C in a 9x13 pan.', 'Bake at 350°F/180°C in a 9x13 pan.'],
])('as written: %s', (typed, result) => expect(shown(typed)).toBe(result))

test.each([
  'Bake 350 g of the dough.',
  'Add 350 ml water and heat.',
  'Makes 350 cookies, bake in batches.',
  'Bake for 300 seconds.',
  'Rotate the pan 180°.',
  'Turn the pan 90 degrees.',
  'Lower the heat by 25 degrees for glass.',
  'Subtract 25°F for convection.',
  'It rises 10 to 15 degrees as it rests.',
  'Hold the knife at a 45° angle.',
  'Give the pan a 180° turn.',
  '12 C popped popcorn',
  '10 C flour',
  'Cook at 450 watts.',
  'Line a 20 x 30cm tin.',
  'Grease a 20 x 30 tin.',
  '2 x 20cm sandwich tins',
  '2 x 9-inch pie crusts',
  '2-9 inch pans',
  '1 - 9x13 pan',
  'Line 2 x 12 hole muffin tins.',
  'Bake 2 x 20 minutes in the pan.',
  '4 1/2" slices ham',
  'Two and a half inches.',
  '1 and 1/2 inches',
  'Three-quarter-inch dice',
  'Two to three inches apart',
  'An 8- or 9-inch pan',
  '9x9 inch or 8x8 inch pan',
  '5\'4"',
  'Bake 1 hour at 300, 325.',
  '3 inch-long pieces',
  'Bake at 3500.',
  'Call 555-350.',
  '1 cup "1905" dressing',
  'Bake 2 x 20 minutes.',
  'Divide into 8 in the bowl.',
  'Mix 2 x 400 g cans.',
  'An inch and a half thick.',
  'Three-quarters of an inch.',
  'Butter 3- 9 inch pans.',
  'Cut 10 1/4-inch slices.',
  'Cut into 1- to 2-inch pieces.',
  'Use a 10-inch (25 cm) skillet.',
  'Use a 25 cm (10 inch) skillet.',
  'Bake at 350°F (180°C).',
  'Bake at 350°F or 180°C.',
])('stays as typed: %s', (typed) => expect([shown(typed), shown(typed, 'metric'), shown(typed, 'both')]).toEqual([typed, typed, typed]))

test.each([
  ['Bake at 350 in a 9x13 pan.', 'Bake at 350°F / |175°C| in a 9x13 / |23 × 33 cm| pan.', 'Bake at |175°C| in a |23 × 33 cm| pan.'],
  ['Heat oven to 325-350°F.', 'Heat oven to 325-350°F / |165–175°C|.', 'Heat oven to |165–175°C|.'],
  [
    'Roast at 425 until the thigh reads 165°F.',
    'Roast at 425°F / |220°C| until the thigh reads 165°F / |74°C|.',
    'Roast at |220°C| until the thigh reads |74°C|.',
  ],
  ['Boil the syrup to 240°F.', 'Boil the syrup to 240°F / |116°C|.', 'Boil the syrup to |116°C|.'],
  ['Use an 8-inch pan.', 'Use an 8-inch / |20-cm| pan.', 'Use a |20-cm| pan.'],
  ['Use a 7-inch pan.', 'Use a 7-inch / |18-cm| pan.', 'Use an |18-cm| pan.'],
  ['Two 8 ½ by 4 ½ inch pans', 'Two 8 ½ by 4 ½ inch / |22 × 11 cm| pans', 'Two |22 × 11 cm| pans'],
  ['Roll 1/4 to 1/2 inch thick.', 'Roll 1/4 to 1/2 inch / |6 to 13 mm| thick.', 'Roll |6 to 13 mm| thick.'],
  ['Cut 1½” long, 2" x ⅛" wide.', 'Cut 1½” / |4 cm| long, 2" x ⅛" / |5 × 0.3 cm| wide.', 'Cut |4 cm| long, |5 × 0.3 cm| wide.'],
  ['Cut into half-inch cubes.', 'Cut into half-inch / |13-mm| cubes.', 'Cut into |13-mm| cubes.'],
  ['Leave an inch between.', 'Leave an inch / |2.5 cm| between.', 'Leave |2.5 cm| between.'],
  ['Bake at 180°C.', 'Bake at 180°C / |355°F|.', 'Bake at 180°C.'],
])('%s', (typed, both, metric) =>
  expect([shown(typed, 'both'), shown(typed, 'metric')].map((t) => t.replaceAll('\u00a0', ' '))).toEqual([both, metric]),
)

test('preheating at 350 degrees F (175 degrees C) is not converted again', () => {
  for (const show of [undefined, 'metric', 'both'])
    expect(shown('Heat to 350 degrees F (175 degrees C).', show)).toBe('Heat to 350°F (175°C).')
})

test('long runs of spaces and numbers do not freeze the page', () => {
  const start = performance.now()
  for (const text of [
    `9${' '.repeat(20000)}inch`,
    `9x9${'\t'.repeat(20000)}`,
    `Bake at 350${' '.repeat(20000)}x`,
    '1 '.repeat(10000),
    '9x'.repeat(10000),
    '½'.repeat(20000),
  ])
    withMetric(text, 'both', 'F')
  expect(performance.now() - start).toBeLessThan(2000)
})

test('degrees without a letter go by the rest of the recipe', () => {
  expect(scaleOf(['Bake at 350.', 'Cool to 110°.'])).toBe('F')
  expect(scaleOf(['Bake at 180°C.', 'Cool to 45°.'])).toBe('C')
  expect([scaleOf(['Cool to 110°.']), scaleOf(['Bake at 350°F or 180°C.'])]).toEqual([null, null])
  expect([shown('Cool to 110°.', 'both', 'F'), shown('Cool to 45°.', 'both', 'C'), shown('Cool to 45°.', 'both', null)]).toEqual([
    'Cool to 110°F / |43°C|.',
    'Cool to 45°C / |113°F|.',
    'Cool to 45°.',
  ])
})

test('the book has them in the intro, ingredients, method and notes', () => {
  const book = sampleBook([
    {
      title: 'Cake',
      intro: 'For a 10-inch pan.',
      ingredients: '1/2 cup butter, cut into 1/2-inch cubes',
      steps: 'Bake at 350.',
      notes: [['step', 0, 'tip', 'Or 1 inch apart.']],
    },
  ])
  const recipe = (units) => {
    const [r] = bookPages(book, units && { units: { food: 'both', drink: 'both', ...units } }).chapters[0].recipes
    return [r.intro, r.ingredients[0].before, r.ingredients[0].grams, r.ingredients[0].after, r.steps[0].text, r.notes[0].text].map((t) =>
      t.replaceAll(from, '').replaceAll(to, '').replaceAll('\u00a0', ' '),
    )
  }
  expect(recipe()).toEqual(['For a 10-inch pan.', '½ cup', '113 g', ' butter, cut into ½-inch cubes', 'Bake at 350°F.', 'Or 1 inch apart.'])
  expect(recipe({ oven: 'both' })).toEqual([
    'For a 10-inch / 25-cm pan.',
    '½ cup',
    '113 g',
    ' butter, cut into ½-inch / 13-mm cubes',
    'Bake at 350°F / 175°C.',
    'Or 1 inch / 2.5 cm apart.',
  ])
  expect(recipe({ oven: 'metric' })).toEqual([
    'For a 25-cm pan.',
    '½ cup',
    '113 g',
    ' butter, cut into 13-mm cubes',
    'Bake at 175°C.',
    'Or 2.5 cm apart.',
  ])
})
