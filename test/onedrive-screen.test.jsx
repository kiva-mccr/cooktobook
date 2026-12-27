// @vitest-environment jsdom
// Purpose: connects to OneDrive the way a person does, with a stand-in. Microsoft's
// sign-in page is skipped: the test comes back from it with a code. What all
// services have in common is in exchange.test.js, move.test.js and places-screen.test.jsx.
import 'fake-indexeddb/auto'
import { act, cleanup, configure, render, screen, waitFor } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { load, newRecord, save } from '../src/app/store.js'
import { makeRecipe } from '../src/engine/recipe.js'
import { makeOneDrive } from './data/onedrive.js'

vi.mock('../src/book/background.js', () => ({ makePdf: vi.fn(), makePages: vi.fn() }))
vi.stubEnv('VITE_ONEDRIVE_CLIENT_ID', 'an-id')
vi.stubEnv('VITE_DROPBOX_APP_KEY', 'a-key')
if (!globalThis.crypto.subtle) vi.stubGlobal('crypto', webcrypto)
// jsdom has an ArrayBuffer of its own, and the sign-in library must know both.
Object.defineProperty(ArrayBuffer, Symbol.hasInstance, { value: (one) => Object.prototype.toString.call(one) === '[object ArrayBuffer]' })
const { App } = await import('../src/app/app.jsx')
const { onedrive: ours } = await import('../src/app/onedrive.js')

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
let cloud
let went // where the page was sent

beforeEach(async () => {
  vi.stubGlobal('scrollTo', () => {})
  localStorage.clear()
  cloud = makeOneDrive()
  went = null
  ours.go = (url) => (went = new URL(url))
  vi.stubGlobal('fetch', (...args) => cloud.fetch(...args))
  await save({ gone: (await load()).records.map((r) => r.key), drive: null })
  await add('Soup')
})
afterEach(() => {
  vi.restoreAllMocks()
  return act(cleanup)
})

const leaves = () => waitFor(() => expect(went).toBeTruthy())
/** Allows it on Microsoft's page and comes back. */
async function allow(answer = {}) {
  await leaves()
  cloud.codes.good = answer
  open(`/?code=good&state=${went.searchParams.get('state')}&session_state=x`)
  went = null
}
async function ask() {
  went = null
  open()
  await follow('Kept on this device only')
  await press('Connect OneDrive')
  await leaves()
}
async function connect() {
  await ask()
  await allow()
  await screen.findByText(/^Connected\. Your recipes are in your OneDrive\./)
}

test('connecting asks for our own folder only, and the key goes to Microsoft Graph only', async () => {
  await ask()
  expect(went.origin + went.pathname).toBe('https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize')
  expect(Object.fromEntries(went.searchParams)).toMatchObject({
    client_id: 'an-id',
    response_type: 'code',
    scope: 'openid profile offline_access Files.ReadWrite.AppFolder',
    code_challenge_method: 'S256',
    prompt: 'select_account',
    redirect_uri: `${location.origin}${import.meta.env.BASE_URL}`,
  })
  expect(cloud.calls).toEqual([])
  await allow()
  await screen.findByText(/^Connected\. Your recipes are in your OneDrive\./)
  expect(location.search).toBe('')
  expect(cloud.tab('Recipes').flat()).toContain('Soup')
  expect(new Set(cloud.sent.filter(({ authorization }) => authorization).map(({ hostname }) => hostname))).toEqual(
    new Set(['graph.microsoft.com']),
  )
  expect(cloud.sent.every(({ cache }) => cache === 'no-store')).toBe(true)
  await follow(/^Kept on this device and in/)
  expect((await screen.findByRole('link', { name: 'Open the spreadsheet' })).href).toBe('https://onedrive.live.com/open/AB12!file1')
})

test('a day later one tap goes to Microsoft and back, with the same account, and then syncs', async () => {
  await connect()
  const now = Date.now()
  vi.spyOn(Date, 'now').mockImplementation(() => now + 24 * 60 * 60 * 1000)
  await add('Tea')
  open()
  await press(/^Sync now/)
  await leaves()
  expect(went.searchParams.get('login_hint')).toBe('cook@example.com')
  expect(went.searchParams.has('prompt')).toBe(false)
  await allow()
  await waitFor(() => expect(cloud.tab('Recipes').flat()).toContain('Tea'))
}, 20000)

test('refusing, a code from elsewhere, a code that fails and too little permission change nothing', async () => {
  await ask()
  cloud.codes.good = {}
  open('/?code=good&state=not-ours')
  await screen.findByText(/on this device only/)
  expect(cloud.calls).toEqual([])

  await ask()
  open(`/?error=access_denied&state=${went.searchParams.get('state')}`)
  await screen.findByText('Nothing was changed.')

  await ask()
  open(`/?code=bad&state=${went.searchParams.get('state')}`)
  await screen.findByText('Microsoft did not sign you in. Try again.')

  await ask()
  await allow({ scope: 'openid profile' })
  await screen.findByText(/did not give Crumbmark permission/)
  expect([(await load()).drive, cloud.files, localStorage.getItem('onedrive pass')]).toEqual([undefined, [], null])
}, 20000)

test('another account is not mixed up with this one', async () => {
  await connect()
  localStorage.removeItem('onedrive pass')
  cloud.account = 'other@example.com'
  open()
  await press(/^Sync/)
  await allow()
  await screen.findByText(/another Microsoft account\. This device is connected to cook@example\.com/)
  went = null
  await press(/^Sync/)
  await leaves()
  expect(went.searchParams.get('prompt')).toBe('select_account')
}, 20000)

test('when Microsoft ended it, or the file is open or OneDrive full, it is said so', async () => {
  await connect()
  const says = async (status, words) => {
    cloud.fail = (path) => path.includes('children') && status
    await press('Synced')
    await screen.findByText(words)
  }
  await says(423, /open in Excel\. Close it there/)
  await says(507, /Your OneDrive is full/)
  await says(401, /^Microsoft ended the connection/)
}, 20000)

test('a renamed file is found again, and other files in the folder are left alone', async () => {
  await connect()
  Object.assign(cloud.files[0], { id: 'AB12!new', name: 'Our recipes.xlsx' })
  const other = { id: 'AB12!other', name: 'Shopping.xlsx', tabs: [{ title: 'List', cells: [['milk']] }] }
  cloud.files.unshift(other)
  await add('Tea')
  open()
  await waitFor(() => expect(cloud.tab('Recipes').flat()).toContain('Tea'), { timeout: 10000 })
  expect([cloud.files.length, other.tabs]).toEqual([2, [{ title: 'List', cells: [['milk']] }]])
}, 20000)

test('a download address at Microsoft Graph gets the key it needs', async () => {
  cloud.atGraph = true
  await connect()
  await press('Synced')
  await screen.findByText('Synced. Everything is up to date.')
})

test.each([-7200, 7200])('a device whose clock is wrong can connect (%i)', async (seconds) => {
  cloud.clock = seconds
  await connect()
})

test('an answer that breaks off halfway does not end the connection', async () => {
  await ask()
  cloud.fail = (path) => cloud.calls.length > 1 && path.endsWith('/token') && 'halfway'
  await allow({ refresh_token: 'another' }) // Or what an earlier test was given would do.
  await screen.findByText(/^OneDrive cannot be reached/)
  expect(localStorage.getItem('onedrive pass')).toBeTruthy()
})

test('a tab that wakes after a day waits for a tap, without an error', async () => {
  await connect()
  const now = Date.now()
  vi.spyOn(Date, 'now').mockImplementation(() => now + 24 * 60 * 60 * 1000)
  document.dispatchEvent(new Event('visibilitychange'))
  await screen.findByRole('button', { name: 'Sync now' })
  expect(screen.queryByText(/did not work/)).toBe(null)
})
