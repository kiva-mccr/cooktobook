// @vitest-environment jsdom
// Purpose: connects, syncs and disconnects the way a person does, with a
// stand-in for Google and its sign-in window.
import 'fake-indexeddb/auto'
import { act, cleanup, render, screen, waitFor } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { load, newRecord, save } from '../src/app/store.js'
import { makeRecipe } from '../src/engine/recipe.js'
import { makeGoogle } from './data/google.js'

vi.mock('../src/book/background.js', () => ({ makePdf: vi.fn(), makePages: vi.fn() }))
vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'an-id')
const { App } = await import('../src/app/app.jsx')

const user = userEvent.setup()
const press = async (name) => user.click(await screen.findByRole('button', { name }))
const add = (title) => save({ records: [newRecord(makeRecipe({ title, ingredients: '1 cup milk' }))] })
const open = () => {
  cleanup()
  location.hash = ''
  render(<App />)
}
let google
let asked
let window_ // what Google's window answers

beforeEach(async () => {
  vi.stubGlobal('scrollTo', () => {})
  localStorage.clear()
  sessionStorage.clear()
  google = makeGoogle()
  asked = []
  window_ = (config) => config.callback({ access_token: 'pass', expires_in: 3599, scope: config.scope })
  vi.stubGlobal('fetch', google.fetch)
  vi.stubGlobal('google', {
    accounts: {
      oauth2: {
        initTokenClient: (config) => ({ requestAccessToken: () => (asked.push(config), window_(config)) }),
        hasGrantedAllScopes: (answer, scope) => answer.scope.includes(scope),
      },
    },
  })
  await save({ gone: (await load()).records.map((r) => r.key), drive: null })
  await add('Soup')
})
afterEach(() => act(cleanup))

async function connect() {
  open()
  await user.click(await screen.findByRole('link', { name: 'Kept on this device only' }))
  await press('Connect Google Drive')
  await screen.findByText(/^Connected\./)
}

test('connecting puts the recipes in the spreadsheet, and later changes follow by themselves', async () => {
  open()
  await screen.findByText(/on this device only/)
  expect(google.calls).toEqual([])
  await connect()
  expect(google.tab('Recipes').flat()).toContain('Soup')
  expect(asked[0]).toMatchObject({ prompt: 'select_account', scope: 'https://www.googleapis.com/auth/drive.file' })
  await screen.findByRole('button', { name: 'Synced' })
  await user.click(await screen.findByRole('link', { name: 'Kept on this device and in your Google Drive' }))
  await screen.findByText(/^Your recipes are here \(cook@example.com\)\. Up to date\./)
  expect((await screen.findByRole('link', { name: 'Open the spreadsheet' })).href).toBe('https://docs.google.com/spreadsheets/d/file1/edit')
  await user.click(screen.getByRole('link', { name: /^Back to/ }))

  await user.click(await screen.findByRole('link', { name: 'Soup' }))
  await user.click(await screen.findByRole('link', { name: 'Edit' }))
  await user.click(await screen.findByRole('button', { name: 'Edit as text' }))
  const title = await screen.findByLabelText(/^Title/)
  await user.clear(title)
  await user.type(title, 'Broth')
  await press('Save recipe')
  await waitFor(() => expect(google.tab('Recipes').flat()).toContain('Broth'), { timeout: 15000 })
}, 25000)

test('when the hour is over, the button counts what waits, and one tap syncs', async () => {
  await connect()
  sessionStorage.clear()
  await add('Tea')
  open()
  await press('Sync now, 1 waiting')
  await screen.findByRole('button', { name: 'Synced' })
  expect(asked[1]).toMatchObject({ prompt: '', login_hint: 'cook@example.com' })
  expect(google.tab('Recipes').flat()).toContain('Tea')
})

test('closing Google’s window, or refusing, changes nothing', async () => {
  window_ = (config) => config.error_callback({ type: 'popup_closed' })
  open()
  await user.click(await screen.findByRole('link', { name: 'Kept on this device only' }))
  await press('Connect Google Drive')
  await screen.findByText('Nothing was changed.')
  window_ = (config) => config.error_callback({ type: 'popup_failed_to_open' })
  await press('Connect Google Drive')
  await screen.findByText(/blocked Google’s window/)
  window_ = (config) => config.callback({ access_token: 'pass', expires_in: 3599, scope: 'email' })
  await press('Connect Google Drive')
  await screen.findByText(/needs your permission/)
  expect([google.calls, (await load()).drive]).toEqual([[], undefined])
})

test('disconnecting keeps the recipes here and the spreadsheet there', async () => {
  await connect()
  await user.click(await screen.findByRole('link', { name: 'Kept on this device and in your Google Drive' }))
  await press('Disconnect')
  await user.click(screen.getByRole('link', { name: /^Back to/ }))
  await screen.findByText(/on this device only/)
  expect((await load()).records).toHaveLength(1)
  expect(google.tab('Recipes').flat()).toContain('Soup')
  expect(screen.queryByRole('button', { name: /Sync/ })).toBe(null)
})

test('asks before many recipes are taken off this device', async () => {
  for (const title of ['A', 'B', 'C', 'D', 'E']) await add(title)
  await connect()
  google.tab('Recipes').splice(1)
  for (const tab of ['Ingredients', 'Steps']) google.tab(tab).splice(1)
  await press('Synced')
  await screen.findByText(/^6 recipes are gone or empty in the spreadsheet/)
  expect((await load()).records).toHaveLength(6)
  await press('Put mine back there')
  await waitFor(() => expect(google.tab('Recipes').flat()).toContain('Soup'))
  expect((await load()).records).toHaveLength(6)
})

test('after another account was chosen, the next tap lets you choose again', async () => {
  await connect()
  google.account = 'other@example.com'
  await press('Synced')
  await screen.findByText(/^That is another Google account/)
  google.account = 'cook@example.com'
  await press('Sync now')
  await screen.findByText('Synced. Everything is up to date.')
  expect(asked[1].prompt).toBe('select_account')
})

test('a change that arrives while you type is kept beside yours', async () => {
  await connect()
  await user.click(await screen.findByRole('link', { name: 'Soup' }))
  await user.click(await screen.findByRole('link', { name: 'Edit' }))
  await user.click(await screen.findByRole('button', { name: 'Edit as text' }))
  await user.type(await screen.findByLabelText(/^Title/), ' of mine')
  const [record] = (await load()).records
  const book = { ...record.book, recipes: [{ ...record.book.recipes[0], intro: 'From the phone' }] }
  await save({ records: [{ ...record, book }] })
  new BroadcastChannel('cooktobook').postMessage('saved')
  await new Promise((done) => setTimeout(done, 200))
  await press('Save recipe')
  await screen.findByText(/both versions are kept/)
  expect((await load()).records.map((r) => [r.book.recipes[0].title, r.book.recipes[0].intro]).sort()).toEqual([
    ['Soup (other version)', 'From the phone'],
    ['Soup of mine', ''],
  ])
})

test('one failed save does not stop the next', async () => {
  await connect()
  await add('Tea')
  const put = IDBObjectStore.prototype.put
  let failed = 0
  IDBObjectStore.prototype.put = function (value, key) {
    if (key === 'drive' && value.at !== undefined && !failed++) throw new Error('full')
    return put.call(this, value, key)
  }
  open()
  await screen.findByText(/^Syncing did not work/, undefined, { timeout: 15000 })
  IDBObjectStore.prototype.put = put
  await user.click(await screen.findByRole('button', { name: 'Close' }))
  await user.click(await screen.findByRole('link', { name: 'Kept on this device and in your Google Drive' }))
  await press('Disconnect')
  await user.click(screen.getByRole('link', { name: /^Back to/ }))
  await screen.findByText(/on this device only/)
}, 25000)
