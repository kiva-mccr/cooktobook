// Purpose: which words are marked as unsure, and whether the marks stay on the
// right word when the text is changed.
import { expect, test } from 'vitest'
import { changed } from '../reader-worker.js'
import { marksAfter, marksFor, pieces, readWords, weakAmount, withoutNumbers } from '../src/engine/unsure.js'

const read = (text, ...weak) =>
  readWords(
    text,
    [...text].map((_, i) => (weak.includes(i) ? 0.4 : 0.99)),
  )
const marked = (text, marks) =>
  pieces(text, marks)
    .filter((p) => p.marked)
    .map((p) => p.text)
const unsure = (words) => words.filter((w) => w.unsure).map((w) => w.word)
const became = (raw, weak, text) => marked(text, marksFor(text, read(raw, ...weak)))

test('a word is unsure when one of its letters is, but not for a comma or a dash', () => {
  expect(unsure(read('add the solt, stir', 9))).toEqual(['solt,'])
  expect(unsure(read('add the salt, stir', 12))).toEqual([])
  expect(unsure(read('salt - stir', 5))).toEqual([])
  expect(unsure(read('1.5 lb', 1))).toEqual(['1.5'])
  expect(unsure(readWords('no numbers'))).toEqual([])
  expect(unsure(read('𠮷 cup solt', 7))).toEqual(['solt'])
})

test('marks find their word in the tidied and joined text', () => {
  const words = [...read('2. Mix the toma-', 0), ...read('toes and the solt', 0, 14)]
  const text = 'Mix the tomatoes and the solt'
  const marks = marksFor(text, words)
  expect(marked(text, marks)).toEqual(['tomatoes', 'solt'])
  expect(
    pieces(text, marks)
      .map((p) => p.text)
      .join(''),
  ).toBe(text)
  expect(became('1/4 cup oil at 350°℉', [0, 18], '¼ cup oil at 350°F')).toEqual(['¼', '350°F'])
  expect(became('2 1/2 cups flour', [2], '2½ cups flour')).toEqual(['2½'])
  expect(became('add 2cups', [4], 'add 2 cups')).toEqual(['2', 'cups'])
  expect(became('at 35o°F for', [5], 'at 350°F for')).toEqual(['350°F'])
  expect(became('the pot and the lid', [12], 'the pot and the lid')).toEqual(['the'])
  expect(marksFor('the pot and the lid', read('the pot and the lid', 12))).toEqual([3])
})

test('changing the text moves the marks with their words', () => {
  const [before, marks] = ['Drain tho pasta and add the solt', [1, 5]]
  expect(marksAfter(before, 'Drain the pasta and add the solt', marks)).toEqual([5])
  expect(marksAfter(before, 'Now drain tho pasta and add the solt', marks)).toEqual([2, 6])
  expect(marksAfter(before, before, marks)).toEqual(marks)
  expect(marksAfter(before, '', marks)).toEqual([])
  expect(marksAfter('a', 'b')).toEqual([])
})

test('an answered amount loses its mark, the other numbers only when all are right', () => {
  const text = '½ cup milk (250 ml) at 350°F or solt'
  expect(marked(text, withoutNumbers(text, [0, 3, 6, 8], true))).toEqual(['(250', '350°F', 'solt'])
  expect(marked(text, withoutNumbers(text, [0, 3, 6, 8]))).toEqual(['solt'])
})

test('an unsure number at the start is found', () => {
  expect(weakAmount(read('2 1/2 cups flour', 2))).toBe(true)
  expect(weakAmount(read('2 1/2 cups flour', 2), 1)).toBe(false)
  expect(weakAmount(read('4 ½ cups', 0), 1)).toBe(true)
  expect(weakAmount(read('□ 3 eggs', 2))).toBe(true)
  expect(weakAmount(read('1 to 3 eggs', 5))).toBe(true)
  expect(weakAmount(read('1 can (15 oz)', 7))).toBe(false)
  expect(weakAmount(readWords('3 eggs', [0.7, 1, 1, 1, 1, 1]))).toBe(false)
  expect(weakAmount([])).toBe(false)
})

test('another version of the library stops the build', () => {
  expect(() => changed('something else')).toThrow(/does not fit/)
})
