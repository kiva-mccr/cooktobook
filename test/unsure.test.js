// Purpose: which words are marked as unsure, and whether the marks stay on the
// right word when the text is changed.
import { expect, test } from 'vitest'
import { changed } from '../reader-worker.js'
import { marksFor, pieces, readWords, withoutAmounts } from '../src/engine/unsure.js'

const read = (text, ...weak) => readWords(text, [...text].map((_, i) => (weak.includes(i) ? 0.5 : 0.99)))
const marked = (text, marks) => pieces(text, marks).filter((p) => p.marked).map((p) => p.text)

test('a word is unsure when one of its letters is, but not for a comma or a dash', () => {
  expect(read('add the solt, stir', 9).filter((w) => w.unsure).map((w) => w.word)).toEqual(['solt,'])
  expect(read('add the salt, stir', 12).some((w) => w.unsure)).toBe(false)
  expect(read('salt - stir', 5).some((w) => w.unsure)).toBe(false)
  expect(readWords('no numbers').some((w) => w.unsure)).toBe(false)
})

test('marks find their word in the tidied and joined text', () => {
  const words = [...read('2. Mix the toma-', 13), ...read('toes and the solt', 10, 14)]
  const text = 'Mix the tomatoes and the solt'
  const marks = marksFor(text, words)
  expect(marked(text, marks)).toEqual(['tomatoes', 'the', 'solt'])
  expect(pieces(text, marks).map((p) => p.text).join('')).toBe(text)
  expect(pieces(text, marks)[0].text).toBe('Mix the ')
})

test('an amount and a temperature are found after they were tidied', () => {
  const text = '¼ cup oil at 350°F'
  expect(marked(text, marksFor(text, read('1/4 cup oil at 350°℉', 0, 18)))).toEqual(['¼', '350°F'])
  expect(marked('1½ cups', marksFor('1½ cups', read('11/2 cups', 0)))).toEqual(['1½'])
})

test('a mark goes away with its word, and with an answered amount', () => {
  const text = '½ cup solt'
  const marks = marksFor(text, read(text, 0, 7))
  expect(marked(text, marks)).toEqual(['½', 'solt'])
  expect(marked(text, withoutAmounts(marks))).toEqual(['solt'])
  expect(marked('½ cup salt', marks)).toEqual(['½'])
  expect(withoutAmounts(undefined)).toBe(undefined)
})

test('another version of the library stops the build', () => {
  expect(() => changed('something else')).toThrow(/does not fit/)
})
