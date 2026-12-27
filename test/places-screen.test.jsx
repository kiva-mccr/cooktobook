// @vitest-environment jsdom
// Purpose: connects to Dropbox, moves and follows the way a person does, with
// stand-ins for both services. Dropbox's sign-in page is skipped: the test comes
// back from it with a code.
import 'fake-indexeddb/auto'
import { act, cleanup, configure, render, screen, waitFor } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { load, newRecord, save } from '../src/app/store.js'
import { makeCopy } from '../src/app/backup.js'
import { makeRecipe } from '../src/engine/recipe.js'
import { makeDropbox } from './data/dropbox.js'
import { makeGoogle } from './data/google.js'

vi.mock('../src/book/background.js', () => ({ makePdf: vi.fn(), makePages: vi.fn() }))
vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'an-id')
vi.stubEnv('VITE_DROPBOX_APP_KEY', 'a-key')
if (!globalThis.crypto.subtle) vi.stubGlobal('crypto', webcrypto)
const { App } = await import('../src/app/app.jsx')
const { dropbox: ours } = await import('../src/app/dropbox.js')

configure({ asyncUtilTimeout: 5000 }) // Packing and unpacking Excel files takes a while.
const user = userEvent.setup()
const press = async (name) => user.click(await screen.findByRole('button', { name }))
const follow = async (name) => user.click(await screen.findByRole('link', { name }))
const add = (title) => save({ records: [newRecord(makeRecipe({ title, ingredients: '1 cup milk' }))] })
const open = (address = '/') => {
  cleanup()
  history.replaceState(null, '', address)
  render(<App />)
}
let google
let dropbox
let went // where the page was sent

beforeEach(async () => {
  vi.stubGlobal('scrollTo', () => {})
  localStorage.clear()
  sessionStorage.clear()
  google = makeGoogle()
  dropbox = makeDropbox()
  went = null
  ours.go = (url) => (went = new URL(url))
  vi.stubGlobal('fetch', (url, ...rest) => (new URL(url).hostname.endsWith('dropboxapi.com') ? dropbox : google).fetch(url, ...rest))
  vi.stubGlobal('google', {
    accounts: {
      oauth2: {
        initTokenClient: (config) => ({
          requestAccessToken: () => config.callback({ access_token: 'pass', expires_in: 3599, scope: config.scope }),
        }),
        hasGrantedAllScopes: () => true,
      },
    },
  })
  await save({ gone: (await load()).records.map((r) => r.key), drive: null })
  await add('Soup')
})
afterEach(() => act(cleanup))

/** Allows it on Dropbox's page and comes back. */
async function allow(scope) {
  await waitFor(() => expect(went).toBeTruthy())
  const query = went.searchParams
  dropbox.codes.good = { scope: scope ?? query.get('scope') }
  open(`/?code=good&state=${query.get('state')}`)
  went = null
}
async function connect() {
  open()
  await follow('Kept on this device only')
  await press('Connect Dropbox')
  await allow()
  await screen.findByText(/^Connected\. Your recipes are in your Dropbox\./)
}

test('connecting to Dropbox asks for our own folder only, and stays connected', async () => {
  open()
  await follow('Kept on this device only')
  await press('Connect Dropbox')
  await waitFor(() => expect(went).toBeTruthy())
  expect(went.origin + went.pathname).toBe('https://dropbox.com/oauth2/authorize')
  expect(Object.fromEntries(went.searchParams)).toMatchObject({
    client_id: 'a-key',
    response_type: 'code',
    token_access_type: 'offline',
    code_challenge_method: 'S256',
    redirect_uri: `${location.origin}${import.meta.env.BASE_URL}`,
  })
  expect(dropbox.calls).toEqual([])
  await allow()
  await screen.findByText(/^Connected\. Your recipes are in your Dropbox\./)
  expect(location.search).toBe('')
  expect(dropbox.tab('Recipes').flat()).toContain('Soup')
  expect(dropbox.files.map((f) => f.path)).toEqual(['/Crumbmark recipes.xlsx'])
  open('/#places')
  expect((await screen.findByRole('link', { name: 'Open the spreadsheet' })).href).toBe('https://www.dropbox.com/home/Apps/Crumbmark')
  // Another day, in another tab.
  sessionStorage.clear()
  await add('Tea')
  open()
  await waitFor(() => expect(dropbox.tab('Recipes').flat()).toContain('Tea'), { timeout: 10000 })
  await screen.findByRole('button', { name: 'Synced' })
  expect(google.calls).toEqual([])
}, 20000)

test('Sync in the top bar leads to the services until one is connected', async () => {
  open()
  await follow('Sync')
  await press('Connect Dropbox')
  await allow()
  await screen.findByText(/^Connected\. Your recipes are in your Dropbox\./)
  open()
  await screen.findByRole('button', { name: 'Synced' })
  expect(screen.queryByRole('link', { name: 'Sync' })).toBe(null)
}, 20000)

test('while syncing, a backup is restored: deleted recipes come back everywhere, newer ones stay', async () => {
  await add('Tea')
  open()
  await screen.findByRole('link', { name: 'Kept on this device only' })
  await connect()
  open()
  await screen.findByRole('button', { name: 'Synced' })
  const before = await load()
  const backup = new File([makeCopy(before)], 'b.json', { type: 'application/json' })
  const [soup, tea] = ['Soup', 'Tea'].map((title) => before.records.find((r) => r.book.recipes[0].title === title))
  const newer = {
    ...soup,
    changed: new Date(Date.now() + 1000).toISOString(),
    book: { ...soup.book, recipes: [{ ...soup.book.recipes[0], title: 'Better soup' }] },
  }
  await act(() => save({ records: [newer], gone: [tea.key] }))
  open()
  await waitFor(
    () => {
      expect(dropbox.tab('Recipes').flat()).toContain('Better soup')
      expect(dropbox.tab('Recipes').flat()).not.toContain('Tea')
    },
    { timeout: 10000 },
  )
  await screen.findByRole('button', { name: 'Synced' })
  await follow('Kept on this device and in your Dropbox')
  await user.upload(await screen.findByLabelText('Restore a backup'), backup)
  await screen.findByText('Backup restored: 1 added, 1 left alone because yours is newer.')
  await user.click(screen.getByRole('link', { name: /^Back to/ }))
  // By itself it would wait until ten seconds after the last sync.
  await press('Sync now, 1 waiting')
  await waitFor(() => expect(dropbox.tab('Recipes').flat()).toContain('Tea'))
  await screen.findByRole('button', { name: 'Synced' })
  expect((await load()).records.map((r) => r.book.recipes[0].title).sort()).toEqual(['Better soup', 'Tea'])
}, 40000)

test('refusing, a code from elsewhere, and too little permission change nothing', async () => {
  open()
  await follow('Kept on this device only')
  await press('Connect Dropbox')
  await waitFor(() => expect(went).toBeTruthy())
  dropbox.codes.good = { scope: '' }
  open('/?code=good&state=not-ours')
  went = null
  await screen.findByText(/on this device only/)
  expect(dropbox.calls).toEqual([])

  await follow('Kept on this device only')
  await press('Connect Dropbox')
  await waitFor(() => expect(went).toBeTruthy())
  open(`/?error=access_denied&state=${went.searchParams.get('state')}`)
  await screen.findByText('Nothing was changed.')
  went = null

  await follow('Kept on this device only')
  await press('Connect Dropbox')
  await allow('account_info.read')
  await screen.findByText(/did not give Crumbmark permission/)
  expect([(await load()).drive, dropbox.files]).toEqual([undefined, []])
})

test('moving from Google Drive to Dropbox, and back again', async () => {
  open()
  await follow('Kept on this device only')
  await press('Connect Google Drive')
  await screen.findByText(/^Connected\. Your recipes are in your Google Drive/)
  await follow(/^Kept on this device and in/)
  await press('Move to Dropbox')
  await screen.findByText(/your other devices will ask to connect there too/)
  await press('Cancel')
  await press('Move to Dropbox')
  await press('Move')
  await allow()
  await screen.findByText(/^Moved\. Your recipes are in your Dropbox\./)
  expect((await load()).drive.service).toBe('dropbox')
  expect(google.tab('Settings').find((row) => row[0] === 'moved')).toBeTruthy()

  await follow(/^Kept on this device and in/)
  await press('Move to Google Drive')
  await press('Move')
  await screen.findByText(/^Moved\. Your recipes are in your Google Drive\./)
  expect(google.files).toHaveLength(1)
  expect(google.tab('Settings').find((row) => row[0] === 'moved')).toBe(undefined)
  // It cannot let us in any more.
  await waitFor(() => expect(dropbox.revoked).toEqual(['pass']))
  expect(localStorage.getItem('dropbox pass')).toBe(null)
})

// The other device, as this one sees it.
function moveElsewhere() {
  const copy = structuredClone(dropbox.files[0].tabs)
  dropbox.tab('Settings').push(['moved', JSON.stringify({ service: 'google', file: 'file1' })])
  google.files.push({
    id: 'file1',
    appProperties: { cooktobook: 'recipes' },
    tabs: copy.map(({ title, cells }, sheetId) => ({ title, cells, sheetId, rowCount: 1000, columnCount: 40 })),
  })
}
async function movedElsewhere() {
  await connect()
  moveElsewhere()
  google.edit('Recipes', ['Soup'], 'intro', 'From the laptop')
  await add('Tea')
  open()
  await screen.findByText('Another device moved your recipes to Google Drive.', undefined, { timeout: 10000 })
  expect(screen.queryByRole('button', { name: /Sync/ })).toBe(null)
  expect(dropbox.tab('Recipes').flat()).not.toContain('Tea')
}

test('when another device moved them, one tap follows', async () => {
  await movedElsewhere()
  await press('Connect Google Drive')
  await screen.findByText(/^Connected\. From your Google Drive: 1 updated\./)
  expect(google.tab('Recipes').flat()).toContain('Tea')
  await screen.findByRole('button', { name: 'Synced' })
}, 20000)

test('or this device stays where it is', async () => {
  await movedElsewhere()
  await follow('Choose where')
  await press('Keep using Dropbox here')
  await screen.findByRole('button', { name: 'Synced' })
  expect(dropbox.tab('Recipes').flat()).toContain('Tea')
  expect(screen.queryByText(/Another device moved/)).toBe(null)
  expect(google.calls).toEqual([])
}, 20000)

test('when Dropbox was ended from outside, one tap signs in again', async () => {
  await connect()
  dropbox.revoked.push('pass')
  await press('Synced')
  await screen.findByText(/^Dropbox ended the connection/)
  await add('Tea')
  dropbox.revoked.length = 0
  await press(/^Sync now/)
  await allow()
  await waitFor(() => expect(dropbox.tab('Recipes').flat()).toContain('Tea'))
  expect((await load()).drive.service).toBe('dropbox')
}, 20000)

test('disconnecting ends the permission and keeps the recipes', async () => {
  await connect()
  await follow(/^Kept on this device and in/)
  await press('Disconnect')
  await screen.findByText(/^Disconnected\./)
  await waitFor(() => expect(dropbox.revoked).toEqual(['pass']))
  expect((await load()).records).toHaveLength(1)
  expect(dropbox.tab('Recipes').flat()).toContain('Soup')
  expect(localStorage.getItem('dropbox pass')).toBe(null)
})

test('following away from Dropbox, then disconnecting, leaves no key to Dropbox in the browser', async () => {
  await connect()
  moveElsewhere()
  await add('Tea')
  open()
  await screen.findByText('Another device moved your recipes to Google Drive.', undefined, { timeout: 10000 })
  await press('Connect Google Drive')
  await screen.findByText(/^Connected\./)
  await follow(/^Kept on this device and in/)
  await press('Disconnect')
  await screen.findByText(/^Disconnected\./)
  expect(localStorage.getItem('dropbox pass')).toBe(null)
}, 20000)

test('moving from a Dropbox that ended the connection: goes on, or says what to do', async () => {
  await connect()
  localStorage.removeItem('dropbox pass')
  open()
  await follow(/^Kept on this device and in/)
  await press('Move to Google Drive')
  await press('Move')
  await allow()
  await waitFor(() => expect(document.body.textContent).toMatch(/Moved\.|once more|did not work/))
  expect(document.body.textContent).not.toMatch(/Syncing did not work/)
}, 20000)

test('tapping Sync after the file was replaced and moved says something', async () => {
  await connect()
  dropbox.files[0].id = 'id:replaced'
  moveElsewhere()
  await add('Tea')
  open()
  await press(/^Sync/)
  await screen.findByText('Another device moved your recipes to Google Drive.')
}, 20000)

test('disconnecting in one tab while a sync waits in another', async () => {
  await connect()
  await follow(/^Kept on this device and in/)
  await press('Move to Google Drive')
  await press('Move')
  await screen.findByText(/^Moved\./)
  let go
  vi.stubGlobal(
    'navigator',
    Object.assign(Object.create(navigator), { locks: { request: async (_, work) => (await new Promise((r) => (go = r)), work()) } }),
  )
  await press(/^Sync/)
  await waitFor(() => expect(go).toBeTruthy())
  await save({ drive: null }) // the other tab
  go()
  await new Promise((r) => setTimeout(r, 1500))
  vi.stubGlobal('navigator', Object.getPrototypeOf(navigator))
  expect((await load()).drive).toBe(undefined)
}, 20000)

test('a connect that is turned away leaves no key behind', async () => {
  await connect()
  moveElsewhere()
  localStorage.clear()
  await save({ drive: null })
  open()
  await follow('Kept on this device only')
  await press('Connect Dropbox')
  await allow()
  await screen.findByText(/have moved from there/)
  expect(localStorage.getItem('dropbox pass')).toBe(null)
}, 20000)

test('without a connection, a spreadsheet that was left can be used again', async () => {
  await connect()
  moveElsewhere()
  await save({ drive: null })
  open()
  await follow('Kept on this device only')
  await press('Connect Dropbox')
  await screen.findByText(/have moved from there to Google Drive/)
  await waitFor(() => expect(dropbox.revoked).toEqual(['pass']))
  dropbox.revoked.length = 0
  expect(document.body.textContent).toContain('Your recipes moved from there to Google Drive.')
  await press('Use this one anyway')
  await allow()
  await screen.findByText(/^Connected\./)
  expect(dropbox.tab('Settings').some((row) => row[0] === 'moved')).toBe(false)
}, 20000)

test('when the old place could not be told, it is said so, and told later', async () => {
  await connect()
  await follow(/^Kept on this device and in/)
  await press('Move to Google Drive')
  google.after = () => {
    dropbox.fail = () => 'offline'
  }
  await press('Move')
  await screen.findByText(/^Moved\..*choose “Move here” on them too/)
  await follow(/^Kept on this device and in/)
  await screen.findByText(/^Dropbox could not be told/)
  dropbox.fail = google.after = null
  await follow(/^Back to/)
  await press('Synced')
  await waitFor(() => expect(dropbox.tab('Settings').some((row) => row[0] === 'moved')).toBe(true))
  await waitFor(() => expect(localStorage.getItem('dropbox pass')).toBe(null))
}, 20000)
