// Purpose: checks that brands are found, never change a weight by themselves, and
// are remembered once the user has corrected one.
import { expect, test } from 'vitest'
import { bookPages, printedLine } from '../src/book/pages.js'
import { addPicks, learnBrands, noChoices, pick, setPart, suggest } from '../src/engine/check.js'
import { parseLine } from '../src/engine/parse-line.js'
import { checkBook, makeRecipe, reviseRecipe, typedText } from '../src/engine/recipe.js'
import { scaleLine } from '../src/engine/scale.js'
import { entryName, formatGrams } from '../src/engine/weigh.js'

const options = { measures: 'us', choices: noChoices }
const read = (line, choices) => makeRecipe({ title: 'Test', ingredients: line }, { choices }).ingredients[0]
const say = (line, text, part) => {
  const start = line.original.indexOf(text)
  return setPart(line, start, start + text.length, part, options)
}

test.each([
  ['2 cups King Arthur all-purpose flour', 'King Arthur', 'all-purpose flour', ''],
  ['½ cup butter (Kerrygold), melted', 'Kerrygold', 'butter', 'melted'],
  ['½ cup cold Kerrygold butter, cubed', 'Kerrygold', 'cold butter', 'cubed'],
  ['2 oz Tanqueray London Dry gin', 'Tanqueray', 'London Dry gin', ''],
  ['2 oz gin, preferably Plymouth', 'Plymouth', 'gin', 'preferably'],
  ['1 oz sweet vermouth (Carpano Antica Formula)', 'Carpano Antica Formula', 'sweet vermouth', ''],
  ['1 oz Smith & Cross Jamaican rum', 'Smith & Cross', 'Jamaican rum', ''],
  ['1 oz Punt e Mes vermouth', 'Punt e Mes', 'vermouth', ''],
  ['2 tbsp Red Boat fish sauce', 'Red Boat', 'fish sauce', ''],
  ['King Arthur bread flour, 2 cups', 'King Arthur', 'bread flour', ''],
])('"%s" has the brand %s', (line, brand, ingredient, preparation) => {
  const read = parseLine(line)
  expect([read.brand, read.ingredient, read.preparation, read.doubts]).toEqual([brand, ingredient, preparation, []])
})

test.each([
  '1 oz Campari',
  '1 tsp Tabasco sauce',
  '1 cup Italian parsley',
  '2 Granny Smith apples',
  '1 can San Marzano tomatoes',
  '1 cup Parmigiano-Reggiano',
  '1 tbsp Dijon mustard',
  '2 Yukon Gold potatoes',
  'Kosher salt',
  '1 cup Dutch-process cocoa',
  '2 Cups Unsalted Butter',
  '1 cup Cointreau or triple sec',
  '1 T-bone steak',
  '½ cup Monterey Jack cheese',
  '1 cup Greek yogurt',
])('"%s" has no brand', (line) => expect(parseLine(line).brand).toBe(''))

test('a new brand is asked about before it gets a weight, and then remembered', () => {
  const line = read('2 cups King Arthur flour')
  expect([line.status, line.reason, line.grams]).toEqual(['flagged', 'new brand', null])
  const [plain] = suggest(line, noChoices)
  expect(entryName(plain)).toBe('all-purpose flour')
  const choices = pick(noChoices, line, entryName(plain))
  expect(formatGrams(read('1 cup King Arthur flour', choices).grams)).toBe('120 g')
  expect(read('1 cup Hecker flour', choices).reason).toBe('new brand')
  expect(formatGrams(read('1 cup flour', choices).grams)).toBe('120 g')
})

test('a brand after the ingredient is asked about too, but one given as an example is not', () => {
  expect(read('½ cup butter (Kerrygold), melted').reason).toBe('new brand')
  expect(formatGrams(read('½ cup butter, preferably Kerrygold').grams)).toBe('113 g')
  expect(formatGrams(read('½ cup butter (such as Kerrygold)').grams)).toBe('113 g')
  expect(read('1 stick Kerrygold butter').reason).toBe('new brand')
})

test('a brand with its own weight uses that', () => {
  expect(read('1 tbsp Diamond Crystal kosher salt').grams).toBeCloseTo(8)
  expect(read('1 tbsp Morton kosher salt').grams).toBeCloseTo(16)
  expect(read('1 tsp Morton salt').reason).toBe('which salt?')
})

test('a brand never hides a doubt', () => {
  expect(read('1 heaping cup King Arthur flour').reason).toBe('inexact measure')
  expect(read('2 oz Tanqueray gin').reason).toBe('ounces or fluid ounces?')
  const line = say(read('1 cup lovely milk or cream'), 'lovely', 'brand')
  expect([line.brand, line.reason]).toEqual(['lovely', 'a choice of ingredients'])
})

test('brands are corrected by hand and remembered both ways', () => {
  const missed = say(read('2 tbsp acme mustard'), 'acme', 'brand')
  expect([missed.brand, missed.ingredient]).toEqual(['acme', 'mustard'])
  const guessed = read('1 cup Zorbla cheese')
  expect(guessed.brand).toBe('Zorbla')
  const wrong = say(guessed, 'Zorbla', 'ingredient')
  expect([wrong.brand, wrong.ingredient]).toEqual(['', 'Zorbla cheese'])

  const choices = learnBrands(noChoices, [missed, wrong])
  expect(choices.brands).toEqual({ acme: true, Zorbla: false })
  expect(read('1 cup acme cream', choices).brand).toBe('acme')
  expect(read('2 cups Zorbla cheese', choices).brand).toBe('')
  expect(learnBrands(choices, [guessed]).brands.Zorbla).toBe(true)
  expect(addPicks({ ...noChoices, brands: { other: true } }, noChoices, choices).brands).toEqual({ other: true, acme: true, Zorbla: false })
})

test('the line prints and scales as typed, and the index has the plain name', () => {
  const book = makeRecipe({ title: 'Test', ingredients: '2 oz Tanqueray gin\n½ cup butter (Kerrygold), melted\n2 Zorbla bagels' })
  expect(checkBook(book)).toEqual([])
  expect(book.ingredients.map((line) => printedLine(line).before)).toEqual([
    '2 oz Tanqueray gin',
    '½ cup butter (Kerrygold), melted',
    '2 Zorbla bagels',
  ])
  expect(bookPages(book).index.map((i) => i.name)).toEqual(['Bagels', 'Butter', 'Gin'])
  const twice = book.ingredients.map((line) => scaleLine(line, 2)).map(({ before, after }) => before + after)
  expect(scaleLine(read('2 cups V-8 juice'), 2)).toMatchObject({ before: '4 cups', after: ' V-8 juice', flag: '' })
  expect(twice).toEqual(['4 oz Tanqueray gin', '1 cup butter (Kerrygold), melted', '4 Zorbla bagels'])
})

test('a recipe saved before there were brands stays as it was', () => {
  const book = makeRecipe({ title: 'Old', ingredients: '2 cups King Arthur flour' })
  const [{ brand, ...line }] = book.ingredients
  const old = {
    ...line,
    ingredient: 'King Arthur flour',
    reason: 'not in the table',
    marks: [line.marks[0], line.marks[1], { part: 'ingredient', start: 7, end: 24 }],
  }
  book.ingredients = [old]
  expect(checkBook(book)).toEqual([])
  expect(reviseRecipe(book, { ...typedText(book), title: 'New' }).ingredients).toEqual([old])
  expect(setPart(old, 7, 18, 'brand', options)).toMatchObject({ brand: 'King Arthur', ingredient: 'flour', reason: 'new brand' })
})

test.each(['1 cup granulated Splenda sugar', '1 cup brown Swerve sugar', '1 cup sugar Truvia', '1 tbsp cold Better Than Bouillon milk'])(
  '"%s" is asked about, wherever the brand is',
  (line) => {
    expect(read(line)).toMatchObject({ status: 'flagged', grams: null })
  },
)

test('a choice next to a brand stays in doubt when the line is read again', () => {
  const book = makeRecipe({ title: 'Test', ingredients: '8 oz flour (King Arthur) or cornmeal\n1 lb butter (Kerrygold) or margarine' })
  const metric = reviseRecipe(book, { ...typedText(book), measures: 'metric' })
  expect(metric.ingredients.map((line) => line.reason)).toEqual(['a choice of ingredients', 'a choice of ingredients'])
})

test('in a bigger batch the food gets its plural, not the word before the brand', () => {
  const { before, after } = scaleLine(read('1 ripe Dole banana'), 2)
  expect(before + after).toBe('2 ripe Dole bananas')
})
