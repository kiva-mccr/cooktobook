// Purpose: what is made of the lines that the text reader finds in a photo.
import { expect, test } from 'vitest'
import { canTap, inColumns, maybeAmount, settle, sortPhoto, turnOf, withFraction } from '../src/engine/photo-text.js'

const small = (whole, upper, lower) => ({ whole, upper, lower })

test.each([
  // what was read, what the second look saw, the line, whether to ask
  ['½ cup olive oil', small(0, 1, 3), '⅓ cup olive oil', false],
  ['2½ cups water', small(2, 2, 3), '2⅔ cups water', false],
  ['1½3 cups sugar', small(1, 1, 3), '1⅓ cups sugar', false],
  ['1½ cups flour', small(1, 1, 2), '1½ cups flour', false],
  ['2/ cups sugar', small(0, 1, 4), '¼ cups sugar', true], // they differ on the whole number
  ['13/4 lb chicken', small(0, 3, 4), '¾ lb chicken', true],
  ['1 ½ cups rice', small(0, 1, 2), '1½ cups rice', false], // a wide space: only the reader saw the 1
  ['2 ⅔ cups stock', small(0, 2, 3), '2⅔ cups stock', false],
  ['1½ cups rice', small(0, 1, 2), '½ cups rice', true],
  ['3/4 cup oil', small(0, 3, 4), '¾ cup oil', false],
  ['⅔ s cups stock', small(0, 2, 3), '⅔ s cups stock', true],
  ['¼-½ cup oil', small(0, 1, 4), '¼-½ cup oil', true],
  ['1 cup plus ½ cup cream', undefined, '1 cup plus ½ cup cream', true],
  ['Add ½ cup of the cream', undefined, 'Add ½ cup of the cream', true],
  ['Warm cup of the stock', undefined, 'Warm cup of the stock', true],
  ['Pour in one cup of the stock', undefined, 'Pour in one cup of the stock', false],
  ['⅓ cups rice', small(0, 1, 3), '⅓ cups rice', true], // cups: a 1 before it was lost
  ['1/ cups rice', small(0, 1, 2), '½ cups rice', true],
  ['¾ cup (5% ounces) sugar', small(0, 3, 4), '¾ cup (5% ounces) sugar', true],
  ['Leave about /4 inch at the top', undefined, 'Leave about /4 inch at the top', true],
  ['Add the last l teaspoon salt', undefined, 'Add the last 1 teaspoon salt', false],
  ['1.5 lb beef', undefined, '1.5 lb beef', false],
  ['1,000 ml stock', undefined, '1,000 ml stock', false],
  ['400g flour', undefined, '400g flour', false],
  ['12-15 shrimp', undefined, '12-15 shrimp', false],
  ['1.Warm the rice', undefined, '1. Warm the rice', false],
  ['½ cup oil', 'unclear', '½ cup oil', true],
  ['½ cup oil', undefined, '½ cup oil', true],
  ['11/4 cups oats', 'typed', '1¼ cups oats', false],
  ['1 1/4 cups oats', 'typed', '1¼ cups oats', false],
  ['1/3 cup honey', 'typed', '⅓ cup honey', false],
  ['1/ cups flour', undefined, '1/ cups flour', true],
  ['1% cups flour', undefined, '1% cups flour', true],
  ['3 large eggs', undefined, '3 large eggs', false],
  ['3 cup beans', undefined, '3 cup beans', true],
  ['133 cups water', undefined, '133 cups water', true],
  ['400 g flour', undefined, '400 g flour', false],
  ['cup red pepper', undefined, 'cup red pepper', true],
  ['l egg', undefined, '1 egg', true],
  ['Ingredients', undefined, 'Ingredients', false],
  ['I like it warm, with plenty of butter.', undefined, 'I like it warm, with plenty of butter.', false],
  ['☐ 4 Ib carrots', undefined, '4 lb carrots', false],
  ['Heat to 35o°℉ for 1o minutes', undefined, 'Heat to 350°F for 10 minutes', false],
  ['salt and pepper', undefined, 'salt and pepper', false],
])('%s, seen as %o', (read, seen, text, ask) => expect(settle(read, seen)).toEqual({ text, ask }))

test.each([
  ['½ cup oil', '⅓', '⅓ cup oil', false],
  ['cup red pepper', '¾', '¾ cup red pepper', false],
  ['3 cup beans', '⅔', '⅔ cup beans', true],
  // Is the 2 a whole number, or a piece of ⅔? And was there one before ½?
  ['2½ cups water', '⅔', '2⅔ cups water', true],
  ['2 cups water', '⅔', '2⅔ cups water', true],
  ['½ cups water', '⅔', '⅔ cups water', true],
  ['13 cups water', '⅓', '1⅓ cups water', true],
])('tapping: %s with %s', (text, sign, made, ask) => expect(withFraction(text, sign)).toEqual({ text: made, ask }))

test('a fraction can only be tapped where it is the only one', () => {
  expect(['½ cup oil', '2 cups', 'cup oil'].every(canTap)).toBe(true)
  expect(['¼-½ cup oil', 'Add ½ cup', '1. Add ½ cup'].some(canTap)).toBe(false)
})

test('which lines get a second look', () => {
  expect(['½ cup', '1 egg', '☐ 1/2 cup', '1. Heat the oven'].every(maybeAmount)).toBe(true)
  expect(['Heat it', 'salt'].some(maybeAmount)).toBe(false)
})

// Text at a place on the page. Letters are half as wide as they are high.
const at = (left, top, text, tall = 20, seen) => ({ text, tall, seen, box: [left, top, left + (text.length * tall) / 2, top + tall] })
const page = [
  at(0, 0, 'Home Recipes About', 16),
  at(0, 40, 'Leek and Potato', 44),
  at(0, 90, 'Soup', 44),
  at(0, 150, 'Serves 4'),
  at(0, 200, '3 leeks'),
  at(300, 202, '1. Slice the leeks and cook them in the'),
  at(0, 230, '½ cup chopped flat-leaf', 20, small(0, 1, 3)),
  at(300, 232, 'butter until they are soft.'),
  at(0, 260, 'parsley'),
  at(300, 262, '2. Add the stock and simmer.'),
  at(0, 290, '2½ cups stock', 20, 'unclear'),
]

test('two columns are read one after the other', () => {
  expect(inColumns(page.slice(4)).map((c) => c[0].text)).toEqual(['3 leeks', '1. Slice the leeks and cook them in the'])
})

test('a page becomes a recipe: title on two lines, broken lines joined, website menu left out', () => {
  const lines = sortPhoto([...page].reverse())
  expect(lines.map((l) => `${l.kind}: ${l.text}${l.ask ? ' ?' : ''}`)).toEqual([
    'title: Leek and Potato Soup',
    'yield: Serves 4',
    'ingredient: 3 leeks',
    'ingredient: ⅓ cup chopped flat-leaf parsley',
    'ingredient: 2½ cups stock ?',
    'step: Slice the leeks and cook them in the butter until they are soft.',
    'step: Add the stock and simmer.',
    'skip: Home Recipes About',
  ])
  // Which lines of the photo each was made from
  expect(lines[3].of).toHaveLength(2)
})

const said = (lines) => sortPhoto(lines).map((l) => `${l.kind}: ${l.text}`)

test('the title: bigger than the rest, with the amounts below it, or none', () => {
  const list = [at(0, 60, '1 cup rice'), at(0, 90, '2 eggs')]
  expect(said([at(0, 0, 'Fried Rice', 40), ...list, at(0, 150, 'More to cook', 60)])[0]).toBe('title: Fried Rice')
  expect(said([at(0, 0, '3 leeks', 24), ...list, at(0, 120, 'salt and pepper')])).toEqual([
    'ingredient: 3 leeks',
    'ingredient: 1 cup rice',
    'ingredient: 2 eggs',
    'ingredient: salt and pepper',
  ])
  expect(said([at(0, 0, 'ab')])).toHaveLength(1)
})

test('a doubtful amount stays doubtful whatever the line is called', () => {
  const [, line] = sortPhoto([at(0, 0, 'Fried Rice', 40), at(0, 60, 'Stir in ½ cup of the cream and heat it.'), at(0, 90, '2 eggs')])
  expect(line).toMatchObject({ kind: 'step', ask: true })
})

test('a second photo has no title of its own', () => {
  const lines = sortPhoto([at(0, 0, '3. Blend the soup until it is smooth.'), at(0, 40, '4. Serve it with bread and butter.')], true)
  expect(lines.map((l) => l.kind)).toEqual(['step', 'step'])
  expect(sortPhoto([])).toEqual([])
})

test('which way to turn a photo', () => {
  const page = (wide, high, score) =>
    [0, 1, 2].map(() => ({
      score,
      corners: [
        [0, 0],
        [wide, 0],
        [wide, high],
        [0, high],
      ],
    }))
  expect(turnOf(page(200, 20, 0.97))).toBe(0)
  expect(turnOf(page(200, 20, 0.6))).toBe(180)
  expect(turnOf(page(20, 200, 0.97))).toBe(270)
  expect(turnOf(page(20, 200, 0.6))).toBe(90)
  expect(turnOf([])).toBe(0)
})

test('a screenshot: no clock or buttons among the ingredients, and a title in small letters', () => {
  const lines = [
    '9:42',
    'November 23',
    '10:37 PM',
    'Edit',
    'Corn Cakes',
    '1 cup flour',
    'salt',
    '2 eggs',
    'Mix the flour and eggs in a bowl.',
  ].map((text, i) => at(0, i * 40, text))
  expect(said(lines)).toEqual([
    'title: Corn Cakes',
    'skip: November 23',
    'skip: Edit',
    'ingredient: 1 cup flour',
    'ingredient: salt',
    'ingredient: 2 eggs',
    'step: Mix the flour and eggs in a bowl.',
    'skip: 9:42',
    'skip: 10:37 PM',
  ])
})

test('times beside a recipe are notes, not ingredients or steps', () => {
  const lines = ['Corn Cakes', 'Manual: 10 minutes', '2 hours', '1 hour 5 mins', '1 cup flour', 'Bake for 10 minutes.'].map((text, i) =>
    at(0, i * 40, text),
  )
  expect(said(lines).filter((line) => !line.startsWith('note'))).toEqual([
    'title: Corn Cakes',
    'ingredient: 1 cup flour',
    'step: Bake for 10 minutes.',
  ])
})

test('amounts in a column of their own go with the text beside them', () => {
  const lines = [
    at(0, 0, 'Corn Cakes', 40),
    at(0, 80, '2'),
    at(40, 80, 'cups flour'),
    at(0, 110, '1¼', 20, small(1, 1, 4)),
    at(40, 110, 'teaspoons salt'),
    at(0, 140, '3'),
    at(40, 140, 'eggs'),
  ]
  expect(said(lines)).toEqual(['title: Corn Cakes', 'ingredient: 2 cups flour', 'ingredient: 1¼ teaspoons salt', 'ingredient: 3 eggs'])
  expect(sortPhoto(lines).some((line) => line.ask)).toBe(false)
})

test('an ingredient on two lines: set in, closer together, or left open', () => {
  const lines = [
    at(0, 0, 'Corn Cakes', 40),
    at(0, 80, '1 large onion'),
    at(20, 100, 'thinly sliced'),
    at(0, 130, '1 cup cream, or'),
    at(0, 152, '1 cup milk'),
    at(0, 182, '2 cups sugar (light'),
    at(0, 204, 'or dark)'),
    at(0, 234, 'A few leaves'),
    at(0, 254, 'for garnish'),
    at(0, 284, '2 eggs'),
  ]
  expect(said(lines).slice(1)).toEqual([
    'ingredient: 1 large onion thinly sliced',
    'ingredient: 1 cup cream, or 1 cup milk',
    'ingredient: 2 cups sugar (light or dark)',
    'ingredient: A few leaves for garnish',
    'ingredient: 2 eggs',
  ])
})

test('a word that was broken at the end of a line is whole again', () => {
  const step = (a, b) => said([at(0, 0, 'Corn Cakes', 40), at(0, 80, '2 eggs'), at(0, 150, a), at(0, 174, b)]).at(-1)
  expect(step('Bake the cakes for an addi-', 'tional ten minutes.')).toBe('step: Bake the cakes for an additional ten minutes.')
  expect(step('Cook them over medium-', 'high heat until brown.')).toBe('step: Cook them over medium-high heat until brown.')
})

test('the page beside it is left out', () => {
  const page = [at(100, 0, 'Corn Cakes', 40), at(100, 80, '2 eggs'), at(100, 110, '1 cup flour'), at(100, 140, 'Mix and bake them.')]
  const other = [at(700, 60, '3 cups su'), at(700, 90, 'then stir')].map((line) => ({ ...line, cut: true }))
  expect(said([...page, ...other]).slice(-2)).toEqual(['skip: 3 cups su', 'skip: then stir'])
  expect(said(page.map((line) => ({ ...line, cut: true })))).toHaveLength(4)
})

test('what a website puts around a recipe is left out', () => {
  const lines = [
    at(0, 0, 'Corn Cakes', 40),
    ...[
      'Cuisine American',
      'corn-cakes.example.com',
      '2 eggs',
      '1 cup flour',
      'Step 1',
      'Mix and bake them.',
      'Nutrition',
      'Calories: 98kcal | Fat: 3g',
      'More corn cakes',
    ].map((text, i) => at(0, 80 + i * 40, text)),
  ]
  expect(said(lines).filter((line) => !line.startsWith('skip'))).toEqual([
    'title: Corn Cakes',
    'ingredient: 2 eggs',
    'ingredient: 1 cup flour',
    'step: Mix and bake them.',
  ])
})

// Made-up lines under a title. [left, row, text] or [left, row, text, seen].
const under = (...rows) =>
  sortPhoto([at(0, 0, 'Corn Cakes', 40), ...rows.map(([left, row, text, seen]) => at(left, 80 + row * 30, text, 20, seen))]).slice(1)
const asLines = (lines) => lines.map((line) => `${line.kind}: ${line.text}${line.ask ? ' ?' : ''}`)

test.each([
  ['2', 'cup flour', '2 cup flour ?'],
  ['133', 'cups oats', '133 cups oats ?'],
  ['1', 'cup plus ½ cup cream', '1 cup plus ½ cup cream ?'],
  ['1', '½ cup flour', '1½ cup flour ?'],
  ['2', 'cups flour', '2 cups flour'],
  ['1', '4-ounce can corn', '1 4-ounce can corn'],
  ['1', 'pound beef in 4-inch slices', '1 pound beef in 4-inch slices ?'], // ¼ without its 1
])('an amount in its own column is judged with its unit: %s | %s', (amount, text, made) => {
  expect(asLines(under([0, 0, amount], [40, 0, text]))).toEqual([`ingredient: ${made}`])
})

test('the number of a step in its own column', () => {
  expect(asLines(under([0, 0, '2 eggs'], [0, 3, '1'], [40, 3, 'Cream the butter and sugar.'])).at(-1)).toBe(
    'step: Cream the butter and sugar.',
  )
})

test('decimal amounts are not clocks, and nothing beside a time is lost', () => {
  expect(asLines(under([0, 0, '1.25'], [60, 0, 'kg beef'], [0, 1, '2 eggs'], [0, 2, '0.50'], [60, 2, 'kg onions']))).toEqual([
    'ingredient: 1.25 kg beef',
    'ingredient: 2 eggs',
    'ingredient: 0.50 kg onions',
  ])
  expect(asLines(under([0, 3, '2 eggs'], [0, 4, '1 cup flour'], [600, 4, '1:30']))).toContain('ingredient: 1 cup flour')
})

test('a bracket that is never closed does not swallow the list', () => {
  expect(asLines(under([0, 0, '1 cup flour (sifted'], [0, 1, '2 eggs'], [0, 2, '3 tablespoons milk']))).toHaveLength(3)
})

test('food whose name looks like the parts of a website stays', () => {
  const lines = asLines(
    under(
      [0, 0, '2 cups cashews'],
      [0, 1, 'Nutritional yeast'],
      [0, 2, '1 cup water'],
      [0, 3, 'Duck fat 100 g'],
      [0, 4, 'Course sea salt'],
      [0, 5, 'Step 1:Beat it all.'],
    ),
  )
  expect(lines.filter((line) => line.startsWith('skip'))).toEqual([])
  expect(lines.at(-1)).toBe('step: Beat it all.')
})

test('a photo that fits tightly keeps its own left column', () => {
  const left = ['2 eggs', '1 cup flour', '3 cups milk'].map((text, i) => ({ ...at(0, 80 + i * 30, text), cut: true }))
  const right = [...'abcdef'].map((_, i) => at(500, 80 + i * 60, `Stir in part ${i + 1} of it and wait.`))
  expect(said([at(0, 0, 'Corn Cakes', 40), ...left, ...right]).filter((line) => line.startsWith('ingredient'))).toHaveLength(3)
})

test('amounts after a name, and short lines close together, are not notes or joined', () => {
  expect(asLines(under([0, 0, 'Flour: 2 cups'], [0, 1, 'Sugar: 1 cup'], [0, 2, '2 eggs']))[0]).toBe('ingredient: Flour: 2 cups')
  expect(
    sortPhoto([
      at(0, 0, 'Corn Cakes', 40),
      at(0, 80, '1 cup flour'),
      at(0, 105, 'salt'),
      at(0, 130, 'pepper'),
      at(0, 160, '2 eggs'),
      at(0, 190, '3 cups milk, or a little more'),
    ]),
  ).toHaveLength(6)
})

test('a squeezed fraction that became a whole number is asked about', () => {
  expect(settle('14 teaspoon cayenne').ask).toBe(true)
  expect(settle('12 cups flour').ask).toBe(true)
  expect(settle('2 teaspoon salt').ask).toBe(true)
  expect(settle('2 teaspoons salt').ask).toBe(false)
  expect(settle('8 cups broth').ask).toBe(false)
  expect(settle('134 lb chicken').ask).toBe(true)
  expect(settle('4 lb chicken').ask).toBe(false)
})

test.each([
  ['5 ounces feta, crumbled (about 11/4 cups)', true],
  ['5 ounces feta, crumbled (about 114 cups)', true],
  ['8 ounces walnuts, chopped (about 13 cups)', true],
  ['8 ounces walnuts, chopped (about 1³ cups)', true],
  ['1 pound squash, diced (about 31 cups)', true],
  ['Season with 34 teaspoon salt', true],
  ['Season with / teaspoon salt', true],
  ['Season with ³ teaspoon salt', true],
  ['Stir in the other 3 teaspoon sugar', true],
  ['8 ounces cheese (2 cups grated)', false],
  ['2 sticks butter (16 tablespoons)', false],
  ['8 to 10 cups stock', false],
  ['Season with salt / pepper', false],
  ['1 cup plus 1/2 cup cream', false],
  ['1 cup plus 1 1/2 teaspoon oil', false],
  ['Bring 2.5 cups water to a boil', false],
  ['Pour it into a 4-cup measure', false],
  ['Bake for 12 minutes, then add 3 teaspoons sugar', false],
])('a squeezed fraction further on: %s', (text, ask) => expect(settle(text).ask).toBe(ask))

test('an amount that the reader guessed is asked about', () => {
  const line = (text, top, unsure) => ({
    text,
    box: [0, top, 200, top + 20],
    tall: 20,
    words: [{ word: text.split(' ')[0], guessed: unsure }],
  })
  const lines = sortPhoto(
    [
      line('3 eggs', 0, true),
      line('2 cups milk', 30, false),
      line('1.5 lb beef', 45, true),
      line('1. Beat the eggs until they are light.', 60, true),
    ],
    true,
  )
  expect(lines.map((l) => [l.text, Boolean(l.ask)])).toEqual([
    ['3 eggs', true],
    ['2 cups milk', false],
    ['1.5 lb beef', true],
    ['Beat the eggs until they are light.', false],
  ])
})
