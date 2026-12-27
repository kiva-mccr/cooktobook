// Purpose: checks what correcting a line in the checker does to its weight.
import { expect, test } from 'vitest'
import {
  addOwn,
  addPicks,
  leaveOut,
  noChoices,
  pick,
  pickKey,
  reweigh,
  search,
  setPart,
  suggest,
  withoutSalts,
  withSalts,
} from '../src/engine/check.js'
import { checkBook, makeRecipe, reviseRecipe, typedText } from '../src/engine/recipe.js'
import { entryName, formatGrams } from '../src/engine/weigh.js'

const options = { measures: 'us', choices: noChoices }
const read = (line, choices) => makeRecipe({ title: 'Test', ingredients: line }, { choices }).ingredients[0]
const say = (line, text, part, more = options) => {
  const start = line.original.indexOf(text)
  return setPart(line, start, start + text.length, part, more)
}
const parts = (line) => line.marks.map((m) => `${m.part}: ${line.original.slice(m.start, m.end)}`)

test('taking a word out of the ingredient finds the match', () => {
  const line = read('1 cup lovely flour')
  expect(line.status).toBe('flagged')
  const fixed = say(line, 'lovely', 'none')
  expect(parts(fixed)).toEqual(['quantity: 1', 'unit: cup', 'ingredient: flour'])
  expect([fixed.status, fixed.match, fixed.grams]).toEqual(['weighed', 'all-purpose flour', 120])
})

test('words put back join up again', () => {
  const line = read('1 cup brown sugar, packed')
  const back = say(say(line, 'brown', 'none'), 'brown', 'ingredient')
  expect(back.marks).toEqual(line.marks)
  expect(back.grams).toBe(line.grams)
})

test('a new unit or quantity changes the weight', () => {
  const line = read('2 cups flour')
  expect(say(line, 'cups', 'none').reason).toBe('counted')
  expect(say(line, '2', 'none').reason).toBe('no amount')
  expect(say(say(line, 'cups', 'none'), 'cups', 'unit').grams).toBe(240)
})

test.each([
  ['1 heaping cup lovely flour', 'lovely', 'inexact measure'],
  ['1 cup lovely milk plus 2 tablespoons', 'lovely', 'two amounts'],
])('correcting the name in "%s" does not hide the other doubt', (typed, word, doubt) => {
  const fixed = say(read(typed), word, 'none')
  expect([fixed.status, fixed.reason, fixed.grams]).toEqual(['flagged', doubt, null])
})

test('a choice of ingredients is settled by naming one', () => {
  const line = read('1 cup honey or maple syrup')
  expect(line.reason).toBe('a choice of ingredients')
  const fixed = say(say(line, 'or', 'none'), 'maple syrup', 'none')
  expect([fixed.match, formatGrams(fixed.grams)]).toEqual(['honey', '339 g'])
})

test('corrected lines are still a valid book', () => {
  const book = makeRecipe({ title: 'Test', ingredients: '1 cup very ripe bananas, mashed\n1 cup lovely flour, sifted' })
  book.ingredients = [say(book.ingredients[0], 'very', 'none'), leaveOut(say(book.ingredients[1], 'flour', 'preparation'))]
  expect(checkBook(book)).toEqual([])
})

test('a picked match is used for the same words only', () => {
  const line = read('1/2 cup chopped black walnuts')
  const choices = pick(noChoices, line, 'walnuts, chopped')
  expect(formatGrams(read('1 cup chopped black walnuts', choices).grams)).toBe('113 g')
  expect(read('1 cup Chopped  Black Walnuts, for the top', choices).status).toBe('weighed')
  expect(read('1 cup chopped black walnuts, ground', choices).status).toBe('flagged')
  expect(read('1 cup black walnuts', choices).status).toBe('flagged')
  expect(read('2 black walnuts', choices).reason).toBe('counted')
})

test('picking does not weigh a line with a doubt', () => {
  const choices = pick(noChoices, read('1 tsp salt'), 'table salt')
  expect(formatGrams(read('1 tsp salt', choices).grams)).toBe('6 g')
  expect(read('1 heaping tsp salt', choices).status).toBe('flagged')
})

test('cold or hot rice is offered cooked rice, and raw rice keeps its own weight', () => {
  for (const typed of [
    '4 cups cold jasmine rice',
    '4 cups hot rice',
    '2 cups jasmine rice, chilled overnight',
    '2 cups cooked rice, basmati',
    '1 cup jasmine rice, cold',
  ]) {
    const line = read(typed)
    const offered = suggest(line, noChoices).map(entryName)
    expect(offered[0], typed).toBe('rice, cooked')
    expect(offered, typed).not.toContain('rice')
    const choices = pick(noChoices, line, 'rice, cooked')
    expect(read(typed, choices).grams / line.quantity, typed).toBeCloseTo(158)
    expect(read('1 cup jasmine rice', choices).grams, typed).toBeCloseTo(198)
  }
  expect(suggest(read('2 cups warm pearl barley'), noChoices).map(entryName)).not.toContain('pearl barley')
  expect(suggest(read('1 cup lovely rice'), noChoices).map(entryName)).toContain('rice')
})

test('salts are offered as table, kosher, sea, and a named kind comes first', () => {
  const names = (typed) =>
    suggest(read(typed), noChoices)
      .slice(0, 4)
      .map((e) => e.names[0])
  expect(names('1 tsp salt')).toEqual(['table salt', 'diamond crystal kosher salt', 'morton kosher salt', 'granulated sea salt'])
  expect(names('1 tsp kosher salt').slice(0, 2)).toEqual(['diamond crystal kosher salt', 'morton kosher salt'])
  expect(names('1 tsp sea salt')[0]).toBe('granulated sea salt')
  expect(read('1 tsp fine sea salt').grams).toBeCloseTo(5.6)
  for (const typed of [
    '1 tsp sea salt',
    '1 tsp coarse sea salt, preferably flaky',
    '1 tsp coarse sea salt (such as Maldon)',
    '1 tsp fine sea salt, like Jacobsen',
  ])
    expect(read(typed).reason, typed).toBe('which salt?')
  expect(read('1 tsp coarse sea salt, plus more flaky salt').grams).toBeCloseTo(5.6)
  expect(names('1 tsp flaky sea salt')).not.toContain('granulated sea salt')
})

test('a salt counts in its own recipe only', () => {
  const [line] = [read('1 tsp salt')]
  const choices = pick(noChoices, line, 'morton kosher salt')
  expect(withoutSalts(choices)).toEqual(noChoices)
  const book = makeRecipe({ title: 'Buns', ingredients: '1 tsp salt\n1 cup flour' })
  book.ingredients[0] = reweigh(book.ingredients[0], { measures: 'us', choices })
  // Kept when the recipe is edited, also for a changed or a second salt line.
  const next = reviseRecipe(
    book,
    { ...typedText(book), ingredients: '2 tsp salt\n1 cup flour\n1 T salt', measures: 'metric' },
    { choices: noChoices },
  )
  expect(next.ingredients.map((l) => l.match)).toEqual(['morton kosher salt', 'all-purpose flour', 'morton kosher salt'])
  // Not copied to another recipe, even if an older version saved it for all.
  expect(read('1 tsp salt', { picks: { salt: 'table salt' }, own: [] }).reason).toBe('which salt?')
})

test.each(['1 tsp salt.', '1 tsp salt*', '1 tsp salt flakes', '1 tsp salt, coarse', '1 tsp fleur de sel'])(
  'a pick for "%s" is not saved for all recipes',
  (typed) => {
    const own = addOwn(noChoices, read(typed), 240)
    expect(withoutSalts(pick(own, read('1 cup lovely flour'), 'all-purpose flour'))).toEqual({
      picks: { 'lovely flour': 'all-purpose flour' },
      own: own.own,
    })
  },
)

test('two salts in one recipe: a third line is asked about', () => {
  const lines = ['table salt', 'morton kosher salt'].map((name) =>
    reweigh(read('1 tsp salt'), { measures: 'us', choices: pick(noChoices, read('1 tsp salt'), name) }),
  )
  expect(read('2 tsp salt', withSalts(noChoices, lines)).reason).toBe('which salt?')
})

test("two recipes can each have the cook's own salt", () => {
  const line = read('1 cup salt')
  const both = withoutSalts(addOwn(withoutSalts(addOwn(noChoices, line, 200)), line, 250))
  expect(both.own.map((e) => e.grams)).toEqual([200, 250])
  expect(pick(both, read('1 cup lovely flour'), 'all-purpose flour').own).toHaveLength(2)
  const salted = reweigh(line, { measures: 'us', choices: addOwn(both, line, 200) })
  expect(reweigh(line, { measures: 'us', choices: withSalts(both, [salted]) }).grams).toBe(200)
})

test('an ingredient called like a built-in property is not a pick', () => {
  expect(read('1 cup constructor').status).toBe('flagged')
})

test('the user can give their own weight', () => {
  const line = read('1 cup cherry jam')
  const choices = addOwn(addOwn(noChoices, line, 300), line, 320)
  expect(choices.own).toHaveLength(1)
  expect(reweigh(line, { measures: 'us', choices }).grams).toBe(320)
  expect(Math.round(reweigh(line, { measures: 'metric', choices }).grams)).toBe(338)
  expect(read('8 oz cherry jam', choices).status).toBe('flagged')
})

test('suggestions put the likeliest first', () => {
  expect(entryName(suggest(read('1/2 cup chopped black walnuts'), noChoices)[0])).toBe('walnuts, chopped')
  expect(suggest(read('1 tsp salt'), noChoices).map(entryName)).toContain('table salt')
  expect(suggest(read('1 cup zzz'), noChoices)).toEqual([])
  expect(search(' BROWN sug', noChoices).map(entryName)).toContain('brown sugar')
})

test('picks are kept under the words before the ingredient too', () => {
  expect(pickKey(read('1 cup chopped pecans, divided'))).toBe('chopped pecans')
  expect(pickKey(read('chopped pecans, divided (about 1 cup)'))).toBe('chopped pecans')
  expect(pickKey(read('pecans, 1 cup'))).toBe('pecans')
})

test.each([
  ['1 heaping cup flour', 'heaping', 'unit'],
  ['1 heaping cup flour', 'heaping', 'quantity'],
  ['1 heaping cup flour', 'heaping', 'preparation'],
  ['1,5 cups flour', ',5 cups', 'quantity'],
  ['1,5 cups flour', '5', 'quantity'],
])('"%s" with "%s" called the %s gets no weight', (typed, text, part) => expect(say(read(typed), text, part).grams).toBe(null))

test.each([
  ['1 cup rice, cooked', '2 cups rice'],
  ['1 cup flour, coconut', '1 cup flour'],
  ['1 cup brown sugar, loosely packed', '1 cup brown sugar, packed'],
  ['1 cup zzz, cooked', '1 cup zzz'],
  ['1 cup zzz', '1 cup zzz, packed'],
  ['1 cup butternut squash, mashed', '1 cup butternut squash, cubed'],
  ['1 cup graham crackers, crushed', '1 cup graham crackers'],
])('your own weight for "%s" is not used for "%s"', (typed, other) => {
  const choices = addOwn(noChoices, read(typed), 50)
  expect(read(typed, choices).grams).toBe(50)
  expect(read(other, choices)).toMatchObject({ grams: read(other).grams, match: read(other).match })
})

test('words that do not change the weight do not matter', () => {
  const choices = pick(noChoices, read('1 tsp salt, divided'), 'table salt')
  expect(read('1 tsp salt', choices).status).toBe('weighed')
})

test('after your own weight, the table can be chosen again', () => {
  const line = read('1 cup rice')
  const choices = pick(addOwn(noChoices, line, 160), line, 'rice')
  expect(read('1 cup rice', choices).grams).toBe(line.grams)
  expect(choices.own).toEqual([])
})

test('picks made in two places are put together', () => {
  const [sugar, jam] = [read('1 cup lovely sugar'), read('1 cup cherry jam')]
  const latest = pick(noChoices, sugar, 'sugar')
  expect(addPicks(latest, noChoices, addOwn(noChoices, jam, 300))).toMatchObject({
    picks: { 'lovely sugar': 'sugar', 'cherry jam': 'cherry jam (my own weight)' },
    own: [{ grams: 300 }],
  })
})

test('a word called "none of these" still tells two ingredients apart', () => {
  const line = say(read('1 cup cooked zzz'), 'cooked', 'none')
  expect(read('1 cup zzz', pick(noChoices, line, 'rice')).status).toBe('flagged')
})
