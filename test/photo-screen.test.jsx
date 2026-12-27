// @vitest-environment jsdom
// Purpose: bringing in a photo the way a person does. The reader itself needs a
// real browser, so its answers are made up here.
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../src/app/app.jsx'
import { load, save } from '../src/app/store.js'
import { readWords } from '../src/engine/unsure.js'
import { Unreadable } from '../src/app/word.js'

const reader = vi.hoisted(() => ({ next: null }))
vi.mock('../src/app/photo.js', () => ({ readPhoto: (file, signal, onStep) => reader.next(signal, onStep) }))

const user = userEvent.setup()
const press = async (name) => user.click(await screen.findByRole('button', { name }))
const at = (top, text, tall = 20, seen) => ({ text, tall, seen, box: [0, top, text.length * 10, top + tall] })
const page = [
  at(0, 'Bean Soup', 44),
  at(60, '½ cup beans', 20, 'unclear'),
  at(90, '2 carrots'),
  at(120, '1. Cook the beans until they are soft.'),
]
const answer = (lines) => async () => ({
  lines,
  piecesOf: (of) => ({ strip: `data:image/jpeg;base64,${of.join()}`, plain: `data:image/jpeg;base64,plain${of.join()}` }),
})
const photo = () => new File(['x'], 'page.jpg', { type: 'image/jpeg' })
const pick = async (name = 'Use a photo') => user.upload(await screen.findByLabelText(name), photo())
const open = () => {
  location.hash = '#add'
  return render(<App />)
}

beforeEach(async () => {
  vi.stubGlobal('scrollTo', () => {})
  URL.createObjectURL = () => 'blob:x'
  Element.prototype.setPointerCapture = () => {}
  URL.revokeObjectURL = () => {}
  localStorage.clear()
  await save({ gone: (await load()).records.map((r) => r.key) })
})
afterEach(() => act(cleanup))

test('a photo: answer the doubtful amount, correct a line, check, save', async () => {
  reader.next = answer(page)
  open()
  await pick()
  await screen.findByText('1 amount needs your eyes.')
  expect(screen.getByRole('button', { name: 'Next: check the weights' }).disabled).toBe(true)
  expect(screen.getAllByAltText('This line in your photo')).toHaveLength(4)
  await user.click(screen.getByLabelText('⅔'))
  await screen.findByDisplayValue('⅔ cup beans')
  fireEvent.input(screen.getByDisplayValue('2 carrots'), { target: { value: '3 carrots' } })
  await press('Next: check the weights')
  await press('Save recipe')
  await screen.findByRole('heading', { name: 'Bean Soup' })
  const [{ book }] = (await load()).records
  expect(book.ingredients.map((l) => l.original)).toEqual(['⅔ cup beans', '3 carrots'])
  expect(JSON.stringify(book)).not.toContain('data:image')
})

test('what was read can be right after all, and another photo adds to the recipe', async () => {
  reader.next = answer(page)
  open()
  await pick()
  await press('“½ cup beans” is right')
  await screen.findByText(/All amounts are answered/)
  reader.next = answer([at(0, '2. Serve the soup with bread and butter.')])
  await pick('Add another photo of this recipe')
  await screen.findByDisplayValue('Serve the soup with bread and butter.')
  expect(screen.getByDisplayValue('½ cup beans')).toBeTruthy()
  expect(screen.getByDisplayValue('Bean Soup')).toBeTruthy()
})

test('a photo that cannot be read says why', async () => {
  reader.next = async () => {
    throw new Unreadable('This picture could not be opened.')
  }
  open()
  await pick()
  await screen.findByText('This picture could not be opened.')
  await screen.findByRole('heading', { name: 'Add a recipe' })
  reader.next = answer([])
  await pick()
  await screen.findByText(/^No text was found/)
})

test('the download is only mentioned when there is one, and the time comes from earlier photos', async () => {
  let done
  let tell
  reader.next = (signal, onStep) => ((tell = onStep), new Promise((resolve) => (done = resolve)))
  localStorage.setItem('photo times', '[18, 90, 12]')
  open()
  await pick()
  await waitFor(() => expect(tell).toBeTruthy())
  await act(async () => tell({ share: 0.25, mb: 37 }))
  await screen.findByText('Getting the reader, 37 MB, only this once: 25%')
  expect(screen.getByRole('progressbar').value).toBe(0.25)
  await act(async () => tell({ had: false }))
  expect(screen.queryByText(/40 MB/)).toBe(null)
  await screen.findByText('About 20 seconds left')
  await act(async () => done(await answer(page)()))
  await screen.findByText('1 amount needs your eyes.')
  // Slower than usual, so it is not remembered.
  expect(JSON.parse(localStorage.getItem('photo times'))).toHaveLength(3)
  tell = null
  await pick('Add another photo of this recipe')
  await waitFor(() => expect(tell).toBeTruthy())
  await act(async () => tell({ had: true }))
  expect(screen.queryByText(/40 MB/)).toBe(null)
  await act(async () => done(await answer(page)()))
  await waitFor(() => expect(JSON.parse(localStorage.getItem('photo times'))).toHaveLength(4))
})

test('words that the reader was unsure of are marked until they are corrected', async () => {
  const words = readWords(
    'Cook the beens until soft.',
    [...'Cook the beens until soft.'].map((_, i) => (i === 11 ? 0.4 : 1)),
  )
  reader.next = answer([page[0], page[2], { ...at(120, '1. Cook the beens until soft.'), words }])
  open()
  await pick()
  await screen.findByText(/The reader was unsure of the/)
  const field = screen.getByLabelText('What was read, unsure of beens')
  expect([...document.querySelectorAll('.typed mark')].map((m) => m.textContent)).toEqual(['beens'])
  fireEvent.input(field, { target: { value: 'Cook the beans until soft.' } })
  await waitFor(() => expect(document.querySelectorAll('mark')).toHaveLength(0))
})

test('cancelling, or doing something else meanwhile, is respected', async () => {
  let done
  reader.next = () => new Promise((resolve) => (done = resolve))
  open()
  await pick()
  await screen.findByRole('heading', { name: 'Reading your photo' })
  await waitFor(() => expect(done).toBeTruthy())
  await press('Cancel')
  await act(async () => done(await answer(page)()))
  expect(localStorage.getItem('typing found')).toBe(null)
  done = null
  await pick()
  await waitFor(() => expect(done).toBeTruthy())
  await act(async () => (location.hash = '#recipes'))
  await act(async () => done(await answer(page)()))
  await screen.findByText(/^The photo has been read/)
  expect(location.hash).toBe('#recipes')
})

test('an amount that may be more than a fraction is asked about until it is confirmed', async () => {
  reader.next = answer([page[0], at(60, '2½ cups stock', 20, 'unclear'), page[2]])
  open()
  await pick()
  await user.click(await screen.findByLabelText('⅔'))
  await screen.findByDisplayValue('2⅔ cups stock')
  await screen.findByText('1 amount needs your eyes.')
  await press('“2⅔ cups stock” is right')
  await screen.findByText(/All amounts are answered/)
})

test('a line from the photo can be called something else, and the question goes with it', async () => {
  reader.next = answer(page)
  open()
  await pick()
  fireEvent.change(await screen.findByLabelText('What is “½ cup beans”?'), { target: { value: 'note' } })
  await waitFor(() => expect(screen.queryByText('1 amount needs your eyes.')).toBe(null))
  fireEvent.change(screen.getByLabelText('What is “½ cup beans”?'), { target: { value: 'ingredient' } })
  await screen.findByText('1 amount needs your eyes.')
})

test('what was brought in while a photo was read is kept', async () => {
  let done
  let stopped
  reader.next = (signal) => new Promise((resolve) => ((done = resolve), (stopped = signal)))
  open()
  await pick()
  await waitFor(() => expect(done).toBeTruthy())
  await act(async () => (location.hash = '#paste'))
  fireEvent.input(await screen.findByLabelText(/^Your text/), { target: { value: 'Buns\n1 cup flour\nMix and bake until brown.' } })
  await press('Next: check it')
  await act(async () => done(await answer(page)()))
  await screen.findByText(/^The photo has been read/)
  const names = () => JSON.parse(localStorage.getItem('typing found')).map((r) => r.lines[0].text)
  expect(names()).toEqual(['Buns', 'Bean Soup'])
  // Another photo of a recipe that is gone, and Cancel stops the reader
  done = null
  await act(async () => (location.hash = '#add'))
  await pick().catch(() => {})
  await waitFor(() => expect(done).toBeTruthy())
  await press('Cancel')
  expect(stopped.aborted).toBe(true)
})

test('a second photo does not end up in another recipe', async () => {
  reader.next = answer(page)
  open()
  await pick()
  await screen.findByDisplayValue('Bean Soup')
  let done
  reader.next = () => new Promise((resolve) => (done = resolve))
  await pick('Add another photo of this recipe')
  await waitFor(() => expect(done).toBeTruthy())
  await act(async () => (location.hash = '#found'))
  await press('“½ cup beans” is right')
  await press('Next: check the weights')
  await screen.findByRole('button', { name: 'Save recipe' })
  await act(async () => done(await answer([at(0, '2. Serve the soup with bread and butter.')])()))
  await screen.findByText(/its lines were not added/)
  expect(localStorage.getItem('typing found')).toBe(null)
})

test('says so when a photo was hard to read', async () => {
  reader.next = async () => ({ ...(await answer(page)()), blurred: true })
  open()
  await pick()
  await screen.findByDisplayValue('Bean Soup')
  await screen.findByText(/^This photo was hard to read/)
})

test('every line stands beside its piece of the photo, and can be corrected', async () => {
  reader.next = answer(page)
  open()
  await pick()
  await screen.findByDisplayValue('Bean Soup')
  expect(screen.getAllByAltText('This line in your photo')).toHaveLength(page.length)
  fireEvent.input(screen.getByDisplayValue('Cook the beans until they are soft.'), { target: { value: 'Cook it\nslowly.' } })
  await screen.findByDisplayValue('Cook it slowly.')
})

test('a tap makes the piece of the photo larger', async () => {
  reader.next = answer(page)
  open()
  await pick()
  const [strip] = await screen.findAllByRole('button', { name: 'This line in your photo' })
  await user.click(strip)
  expect(strip.getAttribute('aria-expanded')).toBe('true')
})

test('a second photo keeps the recipe that is waiting, and its doubtful amount must be answered before Add', async () => {
  reader.next = answer([at(0, 'Plum Pie', 44), at(60, '3 plums'), at(90, '1. Bake the plums until they are soft.')])
  open()
  await pick()
  await user.click(await screen.findByRole('link', { name: 'Back to Add a recipe' }))
  reader.next = answer(page)
  await pick()
  await screen.findByRole('heading', { name: '2 recipes found' })
  screen.getByText('Plum Pie')
  screen.getByText('1 amount needs your eyes')
  expect(screen.getByRole('button', { name: 'Add 2 recipes' }).disabled).toBe(true)
  await user.click(screen.getByRole('link', { name: 'Look at Bean Soup' }))
  await press('“½ cup beans” is right')
  await press('Done')
  await press('Add 2 recipes')
  await screen.findByText(/^Added 2 recipes/)
})

const shown = () => screen.getAllByAltText('This line in your photo').map((img) => img.src.includes('plain'))

test('the photo as it was taken shows while the button is held, or after a tap', async () => {
  reader.next = answer(page)
  open()
  await pick()
  const button = await screen.findByRole('button', { name: 'Photo as taken' })
  expect(shown()).not.toContain(true)
  const now = vi.spyOn(Date, 'now')
  try {
    now.mockReturnValue(1000)
    fireEvent.pointerDown(button)
    await waitFor(() => expect(shown()).not.toContain(false))
    now.mockReturnValue(2000)
    fireEvent.pointerUp(button)
    await waitFor(() => expect(shown()).not.toContain(true))
  } finally {
    now.mockRestore()
  }
  await user.click(button)
  await waitFor(() => expect(shown()).not.toContain(false))
  await user.click(button)
  await waitFor(() => expect(shown()).not.toContain(true))
  button.focus()
  await user.keyboard('{Enter}')
  await waitFor(() => expect(button.getAttribute('aria-pressed')).toBe('true'))
})

test('a browser with little room keeps the recipe without the photo as it was taken', async () => {
  const { setItem } = Storage.prototype
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (name, value) {
    if (value.includes('plain')) throw new Error('full')
    return setItem.call(this, name, value)
  })
  try {
    reader.next = answer(page)
    open()
    await pick()
    await screen.findByDisplayValue('Bean Soup')
    expect(screen.queryByRole('button', { name: 'Photo as taken' })).toBeNull()
    expect(screen.queryByText(/too much for the browser/)).toBeNull()
    expect(localStorage.getItem('typing found')).toContain('Bean Soup')
  } finally {
    full.mockRestore()
  }
})
