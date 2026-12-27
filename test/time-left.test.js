// Purpose: the words and guesses for how long something still takes.
import { expect, test } from 'vitest'
import { downloadLeft, timeLeft, usual } from '../src/app/time-left.js'

test('time left is said roughly', () => {
  expect([3, 11, 55, 58, 61, 200, NaN].map(timeLeft)).toEqual([
    'A few seconds left',
    'About 15 seconds left',
    'About 55 seconds left',
    'About a minute left',
    'About 2 minutes left',
    'About 4 minutes left',
    null,
  ])
})

test('a download is only guessed once it is under way', () => {
  expect(downloadLeft(0.01, 10)).toBe(null)
  expect(downloadLeft(0.5, 1)).toBe(null)
  expect(downloadLeft(0.25, 10)).toBe(30)
})

test('one slow time does not change what is usual', () => {
  expect(usual([8, 60, 7])).toBe(8)
  expect(usual([])).toBe(null)
  expect(usual(null)).toBe(null)
})
