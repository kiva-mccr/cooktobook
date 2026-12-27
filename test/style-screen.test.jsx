// @vitest-environment jsdom
// Purpose: makes, changes and deletes a style the way a person does, with a
// stand-in for the typesetter. Real pages are checked in own-style.test.js.
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from '../src/app/app.jsx'
import { readAnswer, request } from '../src/app/ask-ai.js'
import { makeCopy, mergeCopy, readCopy } from '../src/app/backup.js'
import { load, newRecord, save } from '../src/app/store.js'
import { addFont, addFontText, fontsAsText, FontProblem, keepFonts, readFont } from '../src/book/own-fonts.js'
import { bookPages } from '../src/book/pages.js'
import { familyOf, makePdf, makePicture } from '../src/book/background.js'
import { makeRecipe } from '../src/engine/recipe.js'

vi.mock('../src/book/background.js', () => ({ makePdf: vi.fn(), makePages: vi.fn(), makePicture: vi.fn(), familyOf: vi.fn() }))

const user = userEvent.setup()
const press = async (name) => user.click(await screen.findByRole('button', { name }))
const tick = async (name) => user.click(await screen.findByLabelText(name))
const type = async (label, text) => fireEvent.input(await screen.findByLabelText(label), { target: { value: text } })
const open = (hash = '#book') => {
  cleanup()
  location.hash = hash
  render(<App />)
}
const lastPage = () => makePicture.mock.calls.at(-1)[1]
const file = (name) => new File([new Uint8Array([7, 8, 9])], name)

beforeEach(async () => {
  vi.stubGlobal('scrollTo', () => {})
  localStorage.clear()
  makePdf.mockReset().mockImplementation(async (book, options) => (bookPages(book, options), new Uint8Array([1])))
  makePicture.mockReset().mockImplementation(async (book, options) => (bookPages(book, options), '<svg/>'))
  familyOf.mockReset().mockResolvedValue('Granny Hand')
  URL.createObjectURL = vi.fn(() => 'blob:page')
  URL.revokeObjectURL = vi.fn()
  await keepFonts([])
  await save({
    gone: (await load()).records.map((r) => r.key),
    records: [newRecord(makeRecipe({ title: 'Soup', ingredients: '1 cup milk' }))],
    styles: [],
    wears: {},
    binders: { first: null },
  })
})
afterEach(() => act(cleanup))

test('a style is made, used for the book, changed and deleted', async () => {
  open()
  await press('Make your own')
  await type('Name', 'Beach')
  for (const name of ['Warm', 'Large', 'Centered', 'Plain', 'In brackets', 'Navy', 'Weights']) await tick(name)
  await waitFor(() =>
    expect(lastPage()).toMatchObject({
      style: { letters: 'warm', size: 'large', title: 'centered', steps: 'plain', weights: 'brackets', color: '#1f3a68' },
      units: { food: 'grams' },
    }),
  )
  await press('Save style')
  expect((await screen.findByLabelText('Beach')).checked).toBe(true)
  expect(screen.getByLabelText('Weights').checked).toBe(true)
  await press('Make the PDF')
  await screen.findByText('Your book is ready.')
  expect(makePdf.mock.calls[0][1]).toMatchObject({ style: { name: 'Beach', letters: 'warm' }, units: { food: 'grams' } })
  await press('They’re in my binder')
  await screen.findByText('Your binder is up to date.')

  open()
  await press('Change this style')
  await tick('Typewriter')
  await press('Save style')
  await screen.findByLabelText('Beach')
  const { styles, binders } = await load()
  expect(styles).toMatchObject([{ name: 'Beach', letters: 'typed' }])
  expect(binders.first.now.look.style).toMatchObject({ name: 'Beach', letters: 'warm' })

  await press('Change this style')
  await press('Delete this style')
  await waitFor(() => expect(screen.getByLabelText('Kitchen legible').checked).toBe(true))
  expect(screen.queryByLabelText('Beach')).toBe(null)
  expect(screen.getByRole('img').style.backgroundImage).toContain('kitchen-legible')
  await press('Undo')
  await screen.findByLabelText('Beach')
})

test('a printed recipe uses the style of its book', async () => {
  open('#style')
  await tick('Sturdy')
  await press('Save style')
  await screen.findByLabelText('My style')
  open('#recipe/soup')
  await press('Print this recipe')
  await waitFor(() => expect(makePdf.mock.calls[0]?.[1].style.letters).toBe('sturdy'))
})

test('a style chosen on another device is used here, with its units, also while the page is open', async () => {
  const style = (id, name) => ({
    id,
    name,
    changed: '2026-01-02T00:00:00.000Z',
    letters: 'warm',
    size: 'medium',
    title: 'left',
    steps: 'circles',
    weights: 'bold',
    color: '#1f3a68',
    units: { food: 'grams', drink: 'both' },
  })
  open()
  await tick('Editorial')
  await waitFor(async () => expect((await load()).wears).toEqual({ first: 'editorial' }))
  cleanup()
  await save({ styles: [style('a', 'Beach'), style('b', 'Hills')], wears: { first: 'a' } })
  open()
  expect((await screen.findByLabelText('Beach')).checked).toBe(true)
  expect(screen.getByLabelText('Weights').checked).toBe(true)
  await press('Make the PDF')
  await screen.findByText('Your book is ready.')
  const channel = new BroadcastChannel('cooktobook')
  await save({ wears: { first: 'b' } })
  channel.postMessage('saved')
  await waitFor(() => expect(screen.getByLabelText('Hills').checked).toBe(true))
  expect(screen.queryByText('Your book is ready.')).toBe(null)
  // Another choice does not bring the old style back.
  await tick('A4')
  await waitFor(() => expect(JSON.parse(localStorage.book)).toMatchObject({ style: 'b', paper: 'a4' }))
  expect((await load()).wears).toEqual({ first: 'b' })
  channel.close()
})

test('a deleted style stays away from the book that was printed in it, and Undo outlives another choice', async () => {
  open('#style')
  await type('Name', 'Beach')
  await press('Save style')
  await screen.findByLabelText('Beach')
  await press('Make the PDF')
  await press('They’re in my binder')
  await screen.findByText('Your binder is up to date.')
  open()
  await press('Change this style')
  await press('Delete this style')
  await waitFor(() => expect(screen.getByLabelText('Kitchen legible').checked).toBe(true))
  expect((await load()).wears).toEqual({ first: 'kitchen-legible' })
  await tick('Editorial')
  await waitFor(async () => expect((await load()).wears).toEqual({ first: 'editorial' }))
  screen.getByRole('button', { name: 'Undo' })
  await tick('Kitchen legible')
  await waitFor(async () => expect((await load()).wears).toEqual({ first: 'kitchen-legible' }))
  localStorage.clear()
  open()
  expect((await screen.findByLabelText('Kitchen legible')).checked).toBe(true)
})

test('paper alone says nothing about the style, but printing does', async () => {
  open()
  await tick('A4')
  await waitFor(() => expect(JSON.parse(localStorage.book).paper).toBe('a4'))
  expect((await load()).wears).toEqual({})
  await press('Make the PDF')
  await waitFor(async () => expect((await load()).wears).toEqual({ first: 'kitchen-legible' }))
})

test('two styles never have the same name', async () => {
  for (const name of ['Editorial', 'editorial']) {
    open('#style')
    await type('Name', name)
    await press('Save style')
    await screen.findByRole('button', { name: 'Change this style' })
  }
  expect((await load()).styles.map((s) => s.name)).toEqual(['Editorial 2', 'editorial 3'])
})

test('an AI’s answer fills in the choices, and what was chosen survives a reload', async () => {
  open('#style')
  await type(/Say what you would like/, 'like the sea')
  expect(document.querySelector('pre').textContent).toContain('What I want: like the sea')
  await type(/Paste its answer/, 'I cannot do that.')
  await press('Use this answer')
  await screen.findByText(/No style found/)
  await type(/Paste its answer/, 'name: Sea\nletters: old\ncolor: #7fd4ff')
  await press('Use this answer')
  await screen.findByText(/too pale to read/)
  open('#style')
  expect((await screen.findByLabelText('Name')).value).toBe('Sea')
  expect(screen.getByLabelText('Old style').checked).toBe(true)
  await user.click(screen.getByRole('link', { name: /Back to/ }))
  await press('Make your own')
  expect((await screen.findByLabelText('Name')).value).toBe('My style')
})

test('a color of your own is made dark enough', async () => {
  open('#style')
  fireEvent.change(await screen.findByLabelText('Your own'), { target: { value: '#ffee88' } })
  await screen.findByText(/too pale/)
  fireEvent.change(screen.getByLabelText('Your own'), { target: { value: '#123456' } })
  await waitFor(() => expect(lastPage().style.color).toBe('#123456'))
})

test('a font of your own is kept, and tidied away when no style uses it', async () => {
  open('#style')
  await user.upload(await screen.findByLabelText('Add a font file'), [file('granny.ttf')])
  await tick('Everything')
  await waitFor(() => expect(lastPage().style.font).toMatchObject({ name: 'Granny Hand', family: 'Granny Hand', for: 'all' }))
  const [hash] = lastPage().style.font.files
  await press('Save style')
  await screen.findByRole('button', { name: 'Change this style' })
  expect([...(await readFont(hash))]).toEqual([7, 8, 9])
  await press('Change this style')
  await press('Remove')
  await press('Save style')
  await waitFor(async () => expect(await readFont(hash)).toBe(undefined))
})

test('a font that cannot be used, or is gone, is explained', async () => {
  open('#style')
  familyOf.mockRejectedValue(new FontProblem('This is not a font file.'))
  await user.upload(await screen.findByLabelText('Add a font file'), [file('x.ttf')])
  await screen.findByText('This is not a font file.')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  makePdf.mockRejectedValue(new FontProblem('The font is not on this device.'))
  open()
  await press('Make the PDF')
  await screen.findByText('The font is not on this device.')
})

test('a backup carries styles and their fonts, and the newest style wins', async () => {
  const hash = await addFont(new Uint8Array([200, 0, 9]))
  const style = {
    id: 'a',
    name: 'Beach',
    changed: '2026-01-02T00:00:00.000Z',
    letters: 'warm',
    size: 'small',
    title: 'left',
    steps: 'plain',
    weights: 'bold',
    color: '#1f3a68',
    units: { food: 'both', drink: 'ml' },
    font: { name: 'x', family: 'x', files: [hash], for: 'titles' },
  }
  const data = { ...(await load()), styles: [style] }
  const copy = readCopy(makeCopy({ ...data, fonts: await fontsAsText() }))
  await keepFonts([])
  for (const text of Object.values(copy.fonts)) await addFontText(text)
  expect([...(await readFont(hash))]).toEqual([200, 0, 9])
  expect(mergeCopy(copy, { ...data, styles: [] }).styles).toEqual([style])
  expect(mergeCopy(copy, { ...data, styles: [{ ...style, changed: '2026-01-03T00:00:00.000Z' }] }).styles).toBe(undefined)
  expect(readCopy(JSON.stringify({ ...JSON.parse(makeCopy(data)), styles: [{ id: 1 }], fonts: 3 }))).toMatchObject({
    styles: [],
    fonts: {},
  })
})

test('two tabs that make a style from the same draft both keep theirs', async () => {
  open('#style')
  await type('Name', 'One')
  const draft = localStorage.getItem('typing style new')
  await press('Save style')
  await screen.findByRole('button', { name: 'Change this style' })
  localStorage.setItem('typing style new', draft)
  open('#style')
  await type('Name', 'Two')
  await press('Save style')
  await screen.findByRole('button', { name: 'Change this style' }) // or saving goes on into the next test
  await waitFor(async () => expect((await load()).styles.map((s) => s.name)).toEqual(['One', 'Two']))
})

test('a font in a style that is not saved yet is not tidied away', async () => {
  const hash = await addFont(new Uint8Array([1]))
  localStorage.setItem('typing style other', JSON.stringify({ font: { files: [hash] } }))
  open('#style')
  await press('Save style')
  await screen.findByRole('button', { name: 'Change this style' })
  await new Promise((done) => setTimeout(done, 30))
  expect(await readFont(hash)).toBeTruthy()
})

test('a style cannot be saved while its font is being read', async () => {
  let finish
  familyOf.mockImplementation(() => new Promise((done) => (finish = done)))
  open('#style')
  await user.upload(await screen.findByLabelText('Add a font file'), [file('granny.ttf')])
  expect(screen.getByRole('button', { name: 'Save style' }).disabled).toBe(true)
  await waitFor(() => expect(finish).toBeTruthy())
  finish('Granny Hand')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save style' }).disabled).toBe(false))
})

test('a style deleted elsewhere can still be saved from here', async () => {
  open('#style')
  await press('Save style')
  await press('Change this style')
  await type('Name', 'Kept')
  const hash = location.hash
  await save({ styles: [] })
  open(hash)
  expect((await screen.findByLabelText('Name')).value).toBe('Kept')
  await press('Save style')
  await screen.findByRole('button', { name: 'Change this style' }) // or saving goes on into the next test
  await waitFor(async () => expect((await load()).styles.map((s) => s.name)).toEqual(['Kept']))
})

test('a style that only the binder has stays when something else changes', async () => {
  const style = {
    id: 'b',
    name: 'Printed',
    changed: '2026-01-02T00:00:00.000Z',
    letters: 'warm',
    size: 'small',
    title: 'left',
    steps: 'plain',
    weights: 'bold',
    color: '#1f3a68',
    units: { food: 'grams', drink: 'both' },
  }
  await save({
    binders: {
      first: {
        now: { look: { style, paper: 'a4', notes: [], sections: 'none' }, sheets: {}, contents: true, indexes: true },
        made: null,
        changed: style.changed,
      },
    },
  })
  open()
  await tick('Letter')
  open()
  expect((await screen.findByLabelText('Printed')).checked).toBe(true)
  expect(screen.getByLabelText('Weights').checked).toBe(true)
})

test('an empty name does not stop the sample page, or make it again', async () => {
  open('#style')
  await waitFor(() => expect(makePicture).toHaveBeenCalledTimes(1))
  await type('Name', '')
  await screen.findByAltText('A sample page in this style')
  expect(makePicture).toHaveBeenCalledTimes(1)
})

test('undoing a backup keeps a style made since', async () => {
  const style = (id, name) => ({
    id,
    name,
    changed: '2026-01-02T00:00:00.000Z',
    letters: 'warm',
    size: 'small',
    title: 'left',
    steps: 'plain',
    weights: 'bold',
    color: '#1f3a68',
    units: { food: 'both', drink: 'both' },
  })
  open('#places')
  const backup = new File([makeCopy({ ...(await load()), styles: [style('a', 'Copy')] })], 'b.json', { type: 'application/json' })
  await user.upload(await screen.findByLabelText('Restore a backup'), backup)
  await screen.findByText(/your book styles/)
  await save({ styles: [...(await load()).styles, style('c', 'Other tab')] })
  await press('Undo')
  await waitFor(async () => expect((await load()).styles.map((s) => s.name)).toEqual(['Other tab']))
})

test('answers in the ways AIs write them', () => {
  expect(
    readAnswer(
      'Here you go!\n- **Name:** Harvest\n- **letters**: "Sturdy",\n* size: Large\n`title: centered`\nsteps: triangles\nweights: brackets.\nColour: #2F5D3A',
    ),
  ).toEqual({
    found: { letters: 'sturdy', size: 'large', title: 'centered', weights: 'brackets', color: '#2f5d3a' },
    name: 'Harvest',
    text: 'Style read. Not understood, so left as it was: step numbers. Change anything you like, then save.',
  })
  expect(readAnswer('letters: old (old book, light)').found).toEqual({ letters: 'old' })
  expect(readAnswer('constructor: x\ncolor: red').found).toBe(undefined)
  expect(request('')).toContain('surprise me')
})
