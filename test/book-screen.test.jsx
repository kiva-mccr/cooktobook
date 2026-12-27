// @vitest-environment jsdom
// Purpose: checks the "Print this book" screen, with a stand-in for the typesetter.
// The real PDF is checked in book-pdf.test.js.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import { readFile } from 'node:fs/promises'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Book } from '../src/app/book.jsx'
import { bookPages } from '../src/book/pages.js'
import { makePages, makePdf, stopPages } from '../src/book/background.js'
import { download, keeperReady } from '../src/book/typesetter.js'
import { designHash } from '../tools/previews.js'
import { sampleBook } from './data/sample-book.js'

vi.mock('../src/book/background.js', () => ({ makePdf: vi.fn(), makePages: vi.fn(), stopPages: vi.fn() }))

const user = userEvent.setup()
const press = async (name) => user.click(await screen.findByRole('button', { name }))
const tick = async (name) => user.click(await screen.findByLabelText(name))
const picture = () => screen.getByRole('img').style

beforeEach(() => {
  localStorage.clear()
  makePdf.mockReset().mockImplementation(async (book, options) => (bookPages(book, options), new Uint8Array([1])))
  makePages
    .mockReset()
    .mockImplementation(async () => ['title', 'contents', 'recipe', 'index'].map((name) => ({ name, picture: new Blob([name]) })))
  URL.createObjectURL = vi.fn(() => 'blob:book')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => act(cleanup))

test('makes the book as chosen, and offers it for download', async () => {
  render(<Book book={sampleBook()} />)
  fireEvent.input(await screen.findByLabelText('Title'), { target: { value: 'Mum & Dad’s book' } })
  await tick('Choose')
  await tick('Banana bread')
  await tick('Editorial')
  await tick('A4')
  await tick('A bound book')
  await tick('Name and recipes')
  await tick('Stories')
  await tick('Where there is room')
  await press('Make the PDF')
  const link = await screen.findByRole('link', { name: 'Download PDF' })
  expect([link.getAttribute('href'), link.download]).toEqual(['blob:book', 'Mum-Dad-s-book.pdf'])
  const [book, options] = makePdf.mock.calls[0]
  expect(options).toMatchObject({
    title: 'Mum & Dad’s book',
    style: 'editorial',
    paper: 'a4',
    binding: 'bound',
    sections: 'list',
    notes: ['tip', 'warning'],
    lines: true,
  })
  expect(book.recipes.map((r) => r.title)).toEqual(['Overnight cinnamon rolls', 'Buttermilk pancakes', 'Oatmeal raisin cookies'])
  expect(new Set(book.ingredients.map((i) => i.recipeId)).size).toBe(3)
})

test('a changed setting takes the old PDF away', async () => {
  render(<Book book={sampleBook()} />)
  await press('Make the PDF')
  await screen.findByRole('link', { name: 'Download PDF' })
  await tick('A4')
  expect(screen.queryByRole('link')).toBe(null)
  await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:book'))
})

test('a book that finishes after a change is not offered', async () => {
  let finish
  makePdf.mockImplementation(() => new Promise((done) => (finish = done)))
  render(<Book book={sampleBook()} />)
  await press('Make the PDF')
  await waitFor(() => expect(finish).toBeTruthy())
  await tick('A4')
  finish(new Uint8Array([1]))
  await new Promise((done) => setTimeout(done, 20))
  expect(screen.queryByRole('link')).toBe(null)
  await screen.findByRole('button', { name: 'Make the PDF' })
})

test('the first download is announced and shows how far it is', async () => {
  makePdf.mockImplementation((book, options, onProgress) => (onProgress(0.427), new Promise(() => {})))
  render(<Book book={sampleBook()} />)
  await screen.findByText(/downloads 11 MB, once/)
  await press('Make the PDF')
  await screen.findByText('Getting the typesetter, 11 MB: 42%')
})

test('a failure says what to do, and can be tried again', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  makePdf.mockRejectedValueOnce(new Error('offline'))
  render(<Book book={sampleBook()} />)
  await press('Make the PDF')
  await screen.findByText(/could not be made/)
  await press('Make the PDF')
  await screen.findByText('Your book is ready.')
})

test('an empty title and an empty choice are caught', async () => {
  render(<Book book={sampleBook([{ title: 'Only one', ingredients: '1 tsp salt' }])} />)
  await screen.findByText(/1 line is still waiting/)
  fireEvent.input(await screen.findByLabelText('Title'), { target: { value: '  ' } })
  await press('Make the PDF')
  await screen.findByText('Your book is ready.')
  await tick('Choose')
  await tick('Only one')
  expect((await screen.findByRole('button', { name: 'Make the PDF' })).disabled).toBe(true)
})

test('settings are remembered, and the sample page follows them', async () => {
  render(<Book book={sampleBook()} />)
  expect(picture().backgroundImage).toContain('kitchen-legible-us-letter-binder')
  await tick('Editorial')
  await tick('Tips')
  cleanup()
  render(<Book book={sampleBook()} />)
  expect(picture().backgroundImage).toContain('editorial-us-letter-binder')
  expect(parseFloat(picture().backgroundPosition.split(' ')[1])).toBeCloseTo((5 / 7) * 100)
})

test('every print choice is remembered, and a new book starts with them', async () => {
  render(<Book book={sampleBook()} />)
  for (const name of ['A bound book', 'A4', 'Weights', 'Name only', 'Stories', 'Choose', 'Banana bread']) await tick(name)
  cleanup()
  const isOn = (name) => screen.getByLabelText(name).checked
  render(<Book book={sampleBook()} />)
  expect(['A bound book', 'A4', 'Weights', 'Name only', 'Stories', 'Choose', 'Banana bread', 'Buttermilk pancakes'].map(isOn)).toEqual([
    true,
    true,
    true,
    true,
    false,
    true,
    false,
    true,
  ])
  screen.getByText('Kitchen legible, A4, chapter pages, tips and warnings.')
  cleanup()
  render(<Book id="x" name="Drinks" book={sampleBook()} />)
  expect(['A bound book', 'A4', 'Weights', 'Name only', 'Stories'].map(isOn)).toEqual([true, true, false, true, false])
  expect(screen.getByLabelText('All 4').checked).toBe(true)
})

test('a printed book keeps its look when another book is changed', async () => {
  render(<Book id="x" name="Drinks" book={sampleBook()} />)
  await press('Make the PDF')
  await screen.findByText('Your book is ready.')
  cleanup()
  render(<Book id="y" name="Cakes" book={sampleBook()} />)
  await tick('A4')
  cleanup()
  render(<Book id="x" name="Drinks" book={sampleBook()} />)
  expect(screen.getByLabelText('Letter').checked).toBe(true)
})

test('a download reports its bytes and comes back whole', async () => {
  vi.stubGlobal('fetch', async () => new Response(new Uint8Array([1, 2, 3])))
  const seen = []
  expect([...(await download('/x', (n) => seen.push(n)))]).toEqual([1, 2, 3])
  expect(seen.at(-1)).toBe(3)
  vi.stubGlobal('fetch', async () => new Response('', { status: 404 }))
  await expect(download('/x')).rejects.toThrow('404')
  vi.unstubAllGlobals()
})

test('on a first visit the download waits for the offline part', async () => {
  const workers = Object.assign(new EventTarget(), { controller: null, getRegistration: async () => ({}) })
  const done = vi.fn()
  const waiting = keeperReady(workers).then(done)
  await new Promise((next) => setTimeout(next, 10))
  expect(done).not.toHaveBeenCalled()
  workers.dispatchEvent(new Event('controllerchange'))
  await waiting
  await keeperReady(Object.assign(new EventTarget(), { controller: {} }))
  await keeperReady(Object.assign(new EventTarget(), { controller: null, getRegistration: async () => undefined }))
  await keeperReady(null)
})

test('the sample pages match the design. If this fails, run: npm run previews', async () => {
  expect((await readFile('src/app/previews/design.txt', 'utf8')).trim()).toBe(await designHash())
})

const ownPage = () => screen.findByRole('img', { name: / page of your book$/ })
const onDevice = () => vi.stubGlobal('caches', { match: async () => ({}) })

test('a new device shows the sample page, and gets the typesetter after a tap', async () => {
  let progress
  let finish
  makePages.mockImplementation((book, options, quick, onProgress) => ((progress = onProgress), new Promise((done) => (finish = done))))
  render(<Book book={sampleBook()} />)
  await screen.findByText('Downloads 11 MB, once.')
  expect(makePages).not.toHaveBeenCalled()
  await press('See my own pages')
  expect(document.activeElement.tagName).toBe('FIGURE') // and not lost with the button
  await waitFor(() => expect(progress).toBeTruthy())
  progress(0.427)
  await screen.findByText('Getting the typesetter, 11 MB: 42%')
  screen.getByLabelText('A sample page in this style')
  finish([
    { name: 'title', picture: new Blob() },
    { name: 'recipe', picture: new Blob() },
  ])
  expect((await ownPage()).alt).toBe('Recipe page of your book')
  expect(screen.queryByLabelText('A sample page in this style')).toBe(null)
  await press('Title')
  expect((await ownPage()).alt).toBe('Title page of your book')
})

test('making the PDF first also brings the own pages', async () => {
  render(<Book book={sampleBook()} />)
  await press('Make the PDF')
  await ownPage()
})

test('own pages follow the choices, and the last ones stay in sight meanwhile', async () => {
  onDevice()
  render(<Book book={sampleBook()} />)
  await ownPage()
  await screen.findByText('Pages from your own book.')
  expect(makePages.mock.calls[0][1]).toMatchObject({ title: 'Our recipes', binding: 'binder', paper: 'us-letter' })
  let finish
  makePages.mockImplementationOnce(() => new Promise((done) => (finish = done)))
  await tick('A4')
  await waitFor(() => expect(finish).toBeTruthy())
  await ownPage()
  screen.getByText('Setting your pages…')
  // Changes while it is busy are made in one go, after it.
  await tick('A bound book')
  await tick('Editorial')
  await new Promise((done) => setTimeout(done, 450))
  expect(makePages).toHaveBeenCalledTimes(2)
  finish([{ name: 'recipe', picture: new Blob() }])
  await screen.findByText('Pages from your own book.')
  await new Promise((done) => setTimeout(done, 450))
  expect(makePages).toHaveBeenCalledTimes(4) // a bound book in two goes
  expect(makePages.mock.calls[2][1]).toMatchObject({ paper: 'a4', binding: 'bound', style: 'editorial' })
  vi.unstubAllGlobals()
})

test('a bound book shows its recipe first, and the lists once the page numbers are known', async () => {
  onDevice()
  let count = 0
  URL.createObjectURL.mockImplementation(() => `blob:${++count}`)
  const { unmount } = render(<Book book={sampleBook()} />)
  await ownPage()
  await screen.findByText('Pages from your own book.')
  const names = () => [...document.querySelectorAll('.pages button')].map((button) => button.textContent)
  const pictures = () => [...document.querySelectorAll('.pages img')].map((img) => img.src)
  const all = names()
  expect(all).toContain('Index')
  const before = pictures()
  let finish
  makePages
    .mockResolvedValueOnce(['title', 'recipe'].map((name) => ({ name, picture: new Blob() })))
    .mockImplementationOnce(() => new Promise((done) => (finish = done)))
  await tick('A bound book')
  await waitFor(() => expect(finish).toBeTruthy())
  expect(makePages.mock.calls.slice(-2).map((call) => call[2])).toEqual([true, false])
  screen.getByText('Setting your pages…')
  await waitFor(() => expect(pictures()[0]).not.toBe(before[0]))
  expect(names()).toEqual(all)
  expect(pictures().at(-1)).toBe(before.at(-1))
  expect(URL.revokeObjectURL).not.toHaveBeenCalledWith(before.at(-1))
  // Whoever leaves now must not wait for the rest.
  expect(stopPages).not.toHaveBeenCalled()
  unmount()
  await waitFor(() => expect(stopPages).toHaveBeenCalledTimes(1))
  vi.unstubAllGlobals()
})

test('a page that is switched off gives way to the recipe', async () => {
  onDevice()
  render(<Book book={sampleBook()} />)
  await press('Contents')
  makePages.mockResolvedValue(['title', 'recipe'].map((name) => ({ name, picture: new Blob() })))
  await tick('Name and recipes')
  await waitFor(async () => expect((await ownPage()).alt).toBe('Recipe page of your book'))
  expect(screen.queryByRole('button', { name: 'Contents' })).toBe(null)
  vi.unstubAllGlobals()
})

test('own pages that fail can be tried again', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  makePages.mockRejectedValueOnce(new Error('offline'))
  render(<Book book={sampleBook()} />)
  await press('See my own pages')
  await screen.findByText(/pages could not be made/)
  await press('Try again')
  await ownPage()
})
