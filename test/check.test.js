// Purpose: checks what correcting a line in the checker does to its weight.
import { expect, test } from 'vitest'
import { addOwn, addPicks, leaveOut, noChoices, pick, pickKey, reweigh, search, setPart, suggest } from '../src/engine/check.js'
import { checkBook, makeRecipe } from '../src/engine/recipe.js'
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
  const line = read('1 cup butter or margarine')
  expect(line.reason).toBe('a choice of ingredients')
  const fixed = say(say(line, 'or', 'none'), 'margarine', 'none')
  expect([fixed.match, formatGrams(fixed.grams)]).toEqual(['butter', '226 g'])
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
  const [salt, jam] = [read('1 tsp salt'), read('1 cup cherry jam')]
  const latest = pick(noChoices, salt, 'table salt')
  expect(addPicks(latest, noChoices, addOwn(noChoices, jam, 300))).toMatchObject({ picks: { salt: 'table salt', 'cherry jam': 'cherry jam (my own weight)' }, own: [{ grams: 300 }] })
})

test('a word called "none of these" still tells two ingredients apart', () => {
  const line = say(read('1 cup cooked zzz'), 'cooked', 'none')
  expect(read('1 cup zzz', pick(noChoices, line, 'rice')).status).toBe('flagged')
})
