// @vitest-environment jsdom
// Purpose: shares a book, opens the link as a friend and follows it, with a
// stand-in for Dropbox.
import 'fake-indexeddb/auto'
import { act, cleanup, configure, render, screen, waitFor } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { first } from '../src/app/books.js'
import { load, newRecord, save } from '../src/app/store.js'
import { makeRecipe } from '../src/engine/recipe.js'
import { makeDropbox } from './data/dropbox.js'

vi.mock('../src/book/background.js', () => ({ makePdf: vi.fn(), makePages: vi.fn() }))
vi.stubEnv('VITE_DROPBOX_APP_KEY', 'a-key')
if (!globalThis.crypto.subtle) vi.stubGlobal('crypto', webcrypto)
const { App } = await import('../src/app/app.jsx')

configure({ asyncUtilTimeout: 5000 }) // Packing and unpacking Excel files takes a while.
const user = userEvent.setup()
const press = async (name) => user.click(await screen.findByRole('button', { name }))
const follow = async (name) => user.click(await screen.findByRole('link', { name }))
const add = (title) => save({ records: [newRecord(makeRecipe({ title, ingredients: '1 cup flour', steps: 'Bake.' }))] })
const open = async (hash = '') => {
  await act(cleanup)
  location.hash = hash
  render(<App />)
}
/** Someone else's device: nothing on it. */
const clear = async () => {
  localStorage.clear()
  await save({
    gone: (await load()).records.map((r) => r.key),
    drive: null,
    friends: {},
    shares: {},
    books: [{ id: first, name: 'Our recipes', changed: '2026-01-01T00:00:00.000Z' }],
  })
}
let dropbox

beforeEach(async () => {
  vi.stubGlobal('scrollTo', () => {})
  dropbox = makeDropbox()
  vi.stubGlobal('fetch', (...request) => dropbox.fetch(...request))
  await clear()
  await add('Buns')
})
afterEach(() => act(cleanup))

async function connected() {
  localStorage.setItem('dropbox pass', JSON.stringify({ refresh: 'pass' }))
  const { syncOnce } = await import('../src/app/exchange.js')
  const { serviceOf } = await import('../src/app/services.js')
  await syncOnce(serviceOf('dropbox'), { refresh: 'pass' })
}
async function shareIt() {
  await connected()
  await open()
  await press('Our recipes')
  await follow('Share this book')
  await screen.findByText(/recipes that are yours to share/)
  await user.type(screen.getByLabelText(/Your name, for your friends/), 'Nora')
  await press('Make a friends link')
  return (await screen.findByLabelText('Friends link')).value.split('#')[1]
}

test('without online storage, sharing a book says what is needed first', async () => {
  await open('#share-book')
  await screen.findByText(/connect that first/)
  expect(screen.queryByRole('button', { name: 'Make a friends link' })).toBe(null)
  await follow('Connect your online storage')
  await screen.findByRole('heading', { name: 'Where your recipes are kept' })
})

test('a friend opens the link once, the book stays, and a recipe can be added', async () => {
  const link = await shareIt()
  await clear()
  await open()
  await press(/^Our recipes|CookToBook/).catch(() => {})
  await open(`#${link}`)
  await screen.findByRole('heading', { name: 'Our recipes' })
  await screen.findByText('Nora')
  await waitFor(() => expect(location.hash).toMatch(/^#friends\//))
  expect((await load()).records).toEqual([])

  await follow('Back to Friends')
  await screen.findByText(/Nora · /)
  await screen.findByText(/1 recipe\. Last worked on: Buns\./)
  await follow('Our recipes')
  await follow('Buns')
  await screen.findByText('120 g')
  await press('Add to my recipes')
  await screen.findByRole('link', { name: 'Edit' })
  expect((await load()).records).toHaveLength(1)

  // The way to friends is in the top bar now, with a note the first time.
  await open()
  await screen.findByText(/“Our recipes” is added to your friends/)
  await press('Got it')
  expect(screen.queryByText(/Find it here any time/)).toBe(null)
  await press('Our recipes')
  expect(screen.queryByRole('link', { name: 'What friends are making' })).toBe(null)
  await follow('Friends')

  // Offline, it opens as it was.
  dropbox.fail = () => 'offline'
  await open(location.hash)
  await follow('Our recipes')
  await screen.findByText(/This is how it was last time/)
  await screen.findByRole('link', { name: 'Buns' })
  await press('Remove from my friends')
  await screen.findByLabelText('Paste a friend’s link')
  expect(screen.queryByRole('link', { name: 'Our recipes' })).toBe(null)
  expect((await load()).friends).toEqual({})
  await press('Undo')
  await waitFor(async () => expect(Object.keys((await load()).friends)).toHaveLength(1))
}, 30000)

test('a change goes to friends by itself, and turning the link off ends it', async () => {
  const link = await shareIt()
  const file = () => dropbox.files.find((f) => f.text)
  await open()
  await add('Soup')
  await open()
  await waitFor(() => expect(file().text).toContain('Soup'), { timeout: 12000 })
  // My own link does not make me my own friend.
  await open(`#${link}`)
  await screen.findByText(/This is your own book/)
  expect((await load()).friends).toEqual({})

  await open('#friends')
  await screen.findByText('Friends with the link can see it')
  await press('Change the link to Our recipes')
  await press('Turn the link off')
  await screen.findByText(/The link is off/)
  expect(file().trashed).toBe(true)
  await clear()
  await open(`#${link}`)
  await screen.findByText(/Your friend may have turned it off/)
  expect((await load()).friends).toEqual({})
}, 30000)

test('when friends could not be told, that counts as waiting and is tried again', async () => {
  await shareIt()
  await open()
  dropbox.fail = (path) => (path === '/2/files/list_folder' ? 503 : null)
  await add('Soup')
  await open()
  await screen.findByRole('button', { name: 'Sync now, 1 waiting' }, { timeout: 12000 })
  dropbox.fail = null
  await waitFor(() => expect(dropbox.files.find((f) => f.text).text).toContain('Soup'), { timeout: 15000 })
  await screen.findByRole('button', { name: 'Synced' })
}, 40000)

test('a shared file that was deleted by hand is said, and Sync does not hide it', async () => {
  await shareIt()
  await open()
  dropbox.files.find((f) => f.text).trashed = true
  await press('Synced')
  await screen.findByText(/no longer works, because its file is gone/)
  expect((await load()).shares).toEqual({})
}, 20000)

test('undoing the removal of a friend also brings back what was seen', async () => {
  const link = await shareIt()
  await clear()
  await open(`#${link}`)
  await waitFor(() => expect(location.hash).toMatch(/^#friends\//))
  dropbox.fail = () => 'offline'
  await press('Remove from my friends')
  await press('Undo')
  await screen.findByText(/1 recipe\. Last worked on: Buns\./)
}, 20000)

test('a style with a font of one’s own follows by itself, font and all', async () => {
  const { addFont } = await import('../src/book/own-fonts.js')
  const hash = await addFont(new Uint8Array([7, 8]))
  await connected()
  await open()
  await screen.findByRole('button', { name: 'Synced' })
  await act(async () => {
    await save({
      styles: [
        {
          id: 'a',
          name: 'Beach',
          changed: '2026-01-02T00:00:00.000Z',
          letters: 'warm',
          size: 'medium',
          title: 'left',
          steps: 'circles',
          weights: 'bold',
          color: '#1f3a68',
          units: { food: 'both', drink: 'both' },
          font: { name: 'Granny', family: 'Granny', files: [hash], for: 'titles' },
        },
      ],
      wears: { [first]: 'a' },
    })
  })
  await open()
  await waitFor(() => expect(dropbox.files.map((f) => f.path)).toContain(`/Fonts/${hash}.ttf`), { timeout: 12000 })
  await screen.findByRole('button', { name: 'Synced' })
  expect(dropbox.tab('Settings')).toContainEqual(expect.arrayContaining([`styleOf: ${first}`, 'a']))
  await save({ styles: [], wears: {} })
}, 20000)

test('a font from another device is here before its style is shown', async () => {
  const { hashOf, readFont } = await import('../src/book/own-fonts.js')
  const { serviceOf } = await import('../src/app/services.js')
  const bytes = new Uint8Array([3, 1, 4])
  const hash = await hashOf(bytes)
  await save({
    styles: [
      {
        id: 'a',
        name: 'Beach',
        changed: '2026-01-02T00:00:00.000Z',
        letters: 'warm',
        size: 'medium',
        title: 'left',
        steps: 'circles',
        weights: 'bold',
        color: '#1f3a68',
        units: { food: 'both', drink: 'both' },
        font: { name: 'Granny', family: 'Granny', files: [hash], for: 'titles' },
      },
    ],
    wears: { [first]: 'a' },
  })
  await connected()
  await clear()
  await save({ styles: [], wears: {} })
  dropbox.files.push({ id: 'id:font', path: `/Fonts/${hash}.ttf`, bytes })
  localStorage.setItem('dropbox pass', JSON.stringify({ refresh: 'pass' }))
  await open('#places')
  await press('Connect Dropbox')
  await waitFor(async () => expect((await load()).styles).toHaveLength(1))
  location.hash = '#book'
  await screen.findByLabelText('Beach')
  expect([...(await readFont(hash))]).toEqual([...bytes])
  await save({ styles: [], wears: {} })
}, 20000)

test('a link pasted on the Friends page opens as if it was tapped', async () => {
  const link = await shareIt()
  await clear()
  await open('#friends')
  const field = await screen.findByLabelText('Paste a friend’s link')
  await user.type(field, 'hello')
  await press('Open')
  await screen.findByText(/This is not a link to a recipe or a book/)
  await user.clear(field)
  await user.click(field)
  // The next line of the message must not end up in the link.
  await user.paste(`Look at this (https://example.org/book/#${link}).\nEnjoy!`)
  expect(screen.queryByText(/This is not a link/)).toBe(null)
  await press('Open')
  await screen.findByText(/“Our recipes” is added to your friends/)
  await screen.findByRole('link', { name: 'Buns' })
  expect(Object.keys((await load()).friends)).toEqual([link.split('/')[1]])
}, 30000)

test('in the browser of an iPhone, a friend’s link can be copied for the app', async () => {
  const link = await shareIt()
  await clear()
  await open(`#${link}`)
  await screen.findByRole('link', { name: 'Buns' })
  expect(screen.queryByText(/on your home screen/)).toBe(null)

  const phone = { standalone: false, maxTouchPoints: 5 }
  for (const [name, value] of Object.entries(phone)) Object.defineProperty(navigator, name, { value, configurable: true })
  try {
    await save({ friends: {} })
    await open(`#${link}`)
    await waitFor(() => expect(location.hash).toMatch(/^#friends\//))
    await screen.findByText(/on your home screen/)
    const copied = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    await press('Copy the link')
    await screen.findByText('Copied.')
    // The address is "#friends/…" by now, which would add nothing.
    expect(copied.mock.calls[0][0].split('#')[1]).toBe(link)
    // Coming back to it later, there is nothing to copy.
    await open(location.hash)
    await screen.findByRole('link', { name: 'Buns' })
    expect(screen.queryByText(/on your home screen/)).toBe(null)
  } finally {
    for (const name of Object.keys(phone)) delete navigator[name]
  }
}, 30000)
