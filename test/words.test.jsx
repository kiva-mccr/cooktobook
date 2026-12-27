// @vitest-environment jsdom
import { expect, test } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/preact'
import { useState } from 'preact/hooks'
import { Reading } from '../src/app/checker.jsx'
import { tapped, wordsOf } from '../src/app/words.jsx'
import { noChoices, setPart } from '../src/engine/check.js'
import { makeRecipe } from '../src/engine/recipe.js'

const read = (text) => makeRecipe({ title: 'x', ingredients: text }).ingredients[0]
// Blocks as drawn: words of one block are joined by "+".
const blocks = (line) =>
  wordsOf(line)
    .map((w) => `${w.on ? '+' : ' '}${w.text}`)
    .join('')
    .trim()

test('a line is cut into words, and words of one type are one block', () => {
  expect(blocks(read('1/2 cup sour cream room temperature'))).toBe('1/2 cup sour+cream+room+temperature')
  expect(blocks(read('2 cups flour, sifted'))).toBe('2 cups flour sifted')
  expect(blocks(read('350g flour'))).toBe('350 g flour')
})

test('nothing of a line is lost between its words', () => {
  for (const text of ['1 - 2 cups flour (sifted), or more', '1 cup 🍋', '½ cup half-and-half', '(optional) 1 tbsp sugar']) {
    const all = wordsOf(read(text))
      .map((w) => w.before + w.text + w.after)
      .join('')
    expect(all.replace(/\s/g, '')).toBe(text.replace(/\s/g, ''))
  }
})

test('a second tap takes the words in between, and a tap inside starts over', () => {
  const one = tapped(null, 3)
  expect(one).toEqual({ from: 3, to: 3 })
  expect(tapped(one, 3)).toBe(null)
  expect(tapped(one, 5)).toEqual({ from: 3, to: 5 })
  expect(tapped({ from: 3, to: 5 }, 1)).toEqual({ from: 5, to: 1 })
  expect(tapped({ from: 3, to: 5 }, 4)).toEqual({ from: 4, to: 4 })
})

function show(text) {
  let now
  const One = () => {
    const [line, setLine] = useState(read(text))
    now = line
    return <Reading line={line} rules={{ measures: 'us' }} choices={noChoices} self={{ current: { focus() {} } }} onLine={setLine} />
  }
  render(<One />)
  return () => now
}
const word = (name) => screen.getByRole('button', { name })
const held = () =>
  screen
    .getAllByRole('button', { pressed: true })
    .filter((b) => b.dataset.word)
    .map((b) => b.textContent)

test('sliding across words and picking a type, then putting them back together', () => {
  const line = show('1/2 cup sour cream room temperature')
  expect(screen.queryByRole('group')).toBe(null)
  const row = word('room, ingredient').closest('.words')
  document.elementFromPoint = (x) => row.querySelector(`[data-word="${x}"]`)
  row.setPointerCapture = () => {}
  const slide = (from, to) => {
    fireEvent.pointerDown(row.querySelector(`[data-word="${from}"]`), { isPrimary: true })
    act(() => void row.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: to, buttons: 1 })))
  }
  slide(4, 5)
  fireEvent.pointerUp(row)
  expect(held()).toEqual(['room', 'temperature'])
  fireEvent.click(word('preparation'))
  expect(line()).toMatchObject({ ingredient: 'sour cream', preparation: 'room temperature', status: 'weighed' })
  expect(screen.queryByRole('group')).toBe(null)
  expect(blocks(line())).toBe('1/2 cup sour+cream room+temperature')
  // Scrolling away drops what was highlighted on the way.
  slide(2, 4)
  expect(held()).toHaveLength(3)
  fireEvent.pointerCancel(row)
  expect(screen.queryByRole('group')).toBe(null)
  // Combining: two taps and a type.
  fireEvent.click(word('sour, ingredient'))
  fireEvent.click(word('temperature, preparation'))
  fireEvent.click(word('ingredient'))
  expect(blocks(line())).toBe('1/2 cup sour+cream+room+temperature')
})

test('letting go outside the row ends the slide', () => {
  show('1 cup light brown sugar')
  const row = word('light, ingredient').closest('.words')
  document.elementFromPoint = () => word('sugar, ingredient')
  fireEvent.pointerDown(word('light, ingredient'), { isPrimary: true })
  act(() => void row.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, buttons: 0 })))
  expect(screen.queryByRole('group')).toBe(null)
})

test('Hebrew and Arabic words stand together and run from the right', () => {
  show('2 cups זית שמן')
  expect([...document.querySelectorAll('.words [dir="rtl"] button')].map((b) => b.textContent)).toEqual(['זית', 'שמן'])
})

test('an amount that reaches into brackets is asked about', () => {
  const line = read('1 (8 oz) cup flour')
  expect(setPart(line, 0, 12, 'quantity', { measures: 'us' })).toMatchObject({ status: 'flagged', reason: 'two amounts' })
})
