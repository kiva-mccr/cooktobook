// Purpose: checks that drinks are read in ounces and millilitres, and that a page
// can leave out the units someone does not use.
import { expect, test } from 'vitest'
import { batchLine, bookPages, measuring, printedLine } from '../src/book/pages.js'
import { formatMl, formatOz } from '../src/engine/pour.js'
import { checkBook, makeRecipe, reviseRecipe, typedText } from '../src/engine/recipe.js'

const make = (ingredients, kind = 'drink', more = {}) => makeRecipe({ title: 'Test', ingredients, kind, ...more })
const said = ({ before, grams, after, alone, flag }) =>
  [before + (grams ? `${alone && /^$|\($/.test(before) ? '' : ' '}*${grams}*` : '') + after, flag].filter(Boolean).join(' !! ')
const all = (book, units, batch = 1) =>
  book.ingredients.map((line) => said(batchLine(line, batch, { units, measures: book.recipes[0].measures })))
const both = { food: 'both', drink: 'both' }

const negroni = make(
  '1 oz Tanqueray gin\n¾ oz Campari\n22.5 ml sweet vermouth\n4.5 cl soda\n2 dashes bitters\n1 barspoon syrup\n1 tsp sugar\n1 strip of orange peel',
)

test('a drink shows ounces, millilitres or both', () => {
  expect(checkBook(negroni)).toEqual([])
  const rest = ['2 dashes bitters', '1 barspoon syrup', '1 tsp sugar', '1 strip of orange peel']
  expect(all(negroni, both)).toEqual([
    '1 oz *30 ml* Tanqueray gin',
    '¾ oz *22.5 ml* Campari',
    '22.5 ml *¾ oz* sweet vermouth',
    '4.5 cl *1½ oz* soda',
    ...rest,
  ])
  expect(all(negroni, { ...both, drink: 'oz' })).toEqual([
    '1 oz Tanqueray gin',
    '¾ oz Campari',
    '*¾ oz* sweet vermouth',
    '*1½ oz* soda',
    ...rest,
  ])
  expect(all(negroni, { ...both, drink: 'ml' })).toEqual([
    '*30 ml* Tanqueray gin',
    '*22.5 ml* Campari',
    '22.5 ml sweet vermouth',
    '4.5 cl soda',
    ...rest,
  ])
})

test('a batch of a drink is scaled in the chosen units', () => {
  expect(all(negroni, { ...both, drink: 'ml' }, 2).slice(0, 5)).toEqual([
    '*60 ml* Tanqueray gin',
    '*45 ml* Campari',
    '45 ml sweet vermouth',
    '9 cl soda',
    '4 dashes bitters',
  ])
  expect(all(negroni, { ...both, drink: 'oz' }, 0.5).slice(0, 3)).toEqual(['½ oz Tanqueray gin', '⅜ oz Campari', '*⅜ oz* sweet vermouth'])
  expect(all(negroni, both, 2)[0]).toBe('2 oz *60 ml* Tanqueray gin')
})

test('food shows cups, grams or both', () => {
  const bread = make('2 cups flour\n1 tsp salt\nhoney (½ c)\nabout 1 cup sugar\n2 eggs\n1 (14 oz) can tomatoes\n100 g rye flour', 'food')
  expect(all(bread, both)).toEqual([
    '2 cups *240 g* flour',
    '1 tsp salt',
    'honey (½ c) *170 g*',
    'about 1 cup *198 g* sugar',
    '2 eggs',
    '1 (14 oz) can *397 g* tomatoes',
    '100 g rye flour',
  ])
  expect(all(bread, { ...both, food: 'cups' })).toEqual([
    '2 cups flour',
    '1 tsp salt',
    'honey (½ c)',
    'about 1 cup sugar',
    '2 eggs',
    '1 (14 oz) can tomatoes',
    '100 g rye flour',
  ])
  expect(all(bread, { ...both, food: 'grams' })).toEqual([
    '*240 g* flour',
    '1 tsp salt',
    'honey (*170 g*)',
    'about *198 g* sugar',
    '2 eggs',
    '1 (14 oz) can *397 g* tomatoes',
    '100 g rye flour',
  ])
  expect(all(make('¼ tsp baking soda', 'food'), { ...both, food: 'grams' }, 0.25)[0]).not.toMatch('!!')
})

test('in food an ounce of gin is still asked about, and a solid in a drink is weighed', () => {
  expect(make('2 oz gin', 'food').ingredients[0].reason).toBe('ounces or fluid ounces?')
  expect(make('4 oz strawberries').ingredients[0]).toMatchObject({ status: 'weighed' })
  expect(make('1 oz lemon or lime juice').ingredients[0]).toMatchObject({ status: 'poured' })
  expect(make('1 heaping cup vodka').ingredients[0]).toMatchObject({ status: 'flagged' })
  expect(make('1 (750 ml) bottle Prosecco').ingredients[0]).toMatchObject({ status: 'skipped' })
  expect(make('1 pint cider', 'drink', { measures: 'metric' }).ingredients[0]).toMatchObject({ status: 'flagged' })
  expect(printedLine(make('1½ oz (45 ml) gin').ingredients[0]).grams).toBe(null)
  expect(all(make('1 to 2 oz soda'), both)).toEqual(['1 to 2 oz *30–60 ml* soda'])
})

test('changing food to drink reads the lines again', () => {
  const food = make('2 oz gin', 'food')
  const drink = reviseRecipe(food, { ...typedText(food), kind: 'drink' })
  expect(drink.ingredients[0]).toMatchObject({ id: food.ingredients[0].id, status: 'poured', reason: '' })
  delete food.recipes[0].kind // as saved before there were drinks
  expect(reviseRecipe(food, { ...typedText(food), title: 'New' }).ingredients).toEqual(food.ingredients)
})

test.each([
  [15, '½ oz'],
  [20, '⅔ oz'],
  [22.5, '¾ oz'],
  [25, '⅞ oz'],
  [13, '0.43 oz'],
  [40, '1⅓ oz'],
  [30, '1 oz'],
  [29.6, '1 oz'],
  [60, '2 oz'],
  [5, '0.17 oz'],
  [4, '0.13 oz'],
  [315, '10½ oz'],
  [750, '25 oz'],
  [1000, '33⅓ oz'],
])('%s ml is %s', (ml, oz) => expect(formatOz(ml)).toBe(oz))
test('millilitres keep the halves on a jigger', () =>
  expect([7.5, 37.5, 10, 118.3].map(formatMl)).toEqual(['7.5 ml', '37.5 ml', '10 ml', '118 ml']))

test('the measuring page says what the units are', () => {
  const titles = (...args) => measuring(...args).map((m) => m.title)
  const [food, drink] = [
    { title: 'A', measures: 'us' },
    { title: 'B', measures: 'us', kind: 'drink' },
  ]
  expect(titles([food])).toEqual(['Weights', 'Cups and spoons', 'Flour', 'Liquids', 'Sources'])
  expect(titles([drink])).toEqual(['Cups and spoons', 'Drinks'])
  expect(titles([food, drink], { food: 'cups', drink: 'ml' })).toEqual(['Cups and spoons', 'Drinks'])
  expect(JSON.stringify(bookPages(negroni, { units: { food: 'both', drink: 'ml' } }).measuring)).toContain('Drinks are in millilitres.')
})

test.each([
  '4 oz blackberries',
  '2 oz fresh ginger',
  '8 oz cucumber, sliced',
  '6 oz watermelon, cubed',
  '4 oz raspberries, frozen',
  '4 oz Driscoll strawberries',
])('"%s" in a drink is a weight', (line) => {
  expect(make(line).ingredients[0]).toMatchObject({ status: 'weighed' })
})
test.each(['1 cup mint leaves', '1 cup watermelon', '1 oz coffee beans'])('"%s" in a drink does not become millilitres', (line) =>
  expect(make(line).ingredients[0].status).not.toBe('poured'),
)
test.each([
  '1 oz Campari',
  '4 oz ginger beer',
  '2 oz orange juice',
  '1 oz orgeat',
  '1 oz strawberry puree',
  '1 oz falernum',
  '1 oz honey syrup',
  '1 oz cream of coconut',
  '½ oz crème de cacao',
  '1 oz egg white',
  '1 oz agave nectar',
  '1 oz honey',
  '1 oz orange squash',
  '2 oz lemon barley',
])('"%s" in a drink is poured', (line) => {
  expect(make(line).ingredients[0].status).toBe('poured')
})

test('words in brackets stay when only grams are shown', () => {
  const lines = make('1 cup (chopped) walnuts\n½ cup (plus more for dusting) flour\n1 cup (8 oz) cream cheese', 'food')
  expect(all(lines, { ...both, food: 'grams' })).toEqual([
    '*113 g* (chopped) walnuts',
    '*60 g* (plus more for dusting) flour',
    '*227 g* cream cheese',
  ])
  expect(all(make('2 oz (white) rum\n1½ oz (3 tbsp) lemon juice'), { ...both, drink: 'ml' })).toEqual([
    '*60 ml* (white) rum',
    '*45 ml* lemon juice',
  ])
})

test('food weighed in ounces', () => {
  const oz = { ...both, weight: 'oz' }
  const food = make(
    '2 cups flour\n2 tsp baking powder\n1 pint milk\n8 oz cream cheese\n240 g sugar\n1 cup (120 g) flour\n1/2 to 3/4 cup sugar\n1 (14 oz) can tomatoes\n2 (14 oz) cans tomatoes\nhoney (1/2 c)\n10 g yeast\n3 eggs',
    'food',
  )
  expect(all(food, oz)).toEqual([
    '2 cups *8.5 oz* flour',
    '2 tsp baking powder',
    '1 pint *1 lb 1.2 oz* milk',
    '8 oz cream cheese',
    '240 g *8.5 oz* sugar',
    '1 cup (120 g) *4.2 oz* flour',
    '½ to ¾ cup *3.5–5.2 oz* sugar',
    '1 (14 oz) can tomatoes',
    '2 (14 oz) cans *1 lb 12 oz* tomatoes',
    'honey (½ c) *6 oz*',
    '10 g yeast',
    '3 eggs',
  ])
  expect(all(food, { ...oz, food: 'grams' }).slice(0, 7)).toEqual([
    '*8.5 oz* flour',
    '2 tsp baking powder',
    '*1 lb 1.2 oz* milk',
    '8 oz cream cheese',
    '*8.5 oz* sugar',
    '*4.2 oz* flour',
    '*3.5–5.2 oz* sugar',
  ])
  expect(all(food, { ...oz, food: 'cups' })[0]).toBe('2 cups flour')
  expect(all(food, oz, 2).slice(0, 5)).toEqual([
    '4 cups *1 lb 0.9 oz* flour',
    '1 tbsp + 1 tsp *0.6 oz* baking powder',
    '2 pints *2 lb 2 oz* milk',
    '16 oz cream cheese',
    '480 g *1 lb 0.9 oz* sugar',
  ])
  expect(all(make('half a pound of butter\n250 ml/8 fl oz milk', 'food'), oz)).toEqual([
    'half a pound of butter',
    '250 ml/8 fl oz *9.1 oz* milk',
  ])
  // Drinks keep their own choice.
  expect(all(negroni, oz)[0]).toBe('1 oz *30 ml* Tanqueray gin')
  const text = JSON.stringify(bookPages(food, { units: oz }).measuring)
  expect(text).toMatch('not fluid ounces')
  expect(text).not.toMatch('grams')
})
