// @vitest-environment jsdom
// Purpose: flips the app between light and dark, the way a person does.
import { readFileSync } from 'node:fs'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { LookButton, wear } from '../src/app/look.jsx'
import { recall } from '../src/app/remember.js'

const page = readFileSync('index.html', 'utf8')
const root = document.documentElement
let device
const setDevice = (dark) => ((device.matches = dark), device.dispatchEvent(new Event('change')))
const press = (name) => fireEvent.click(screen.getByRole('button', { name }))
const bars = () => [...document.querySelectorAll('meta[data-look]')].map((bar) => bar.media)

beforeEach(() => {
  device = Object.assign(new EventTarget(), { matches: false })
  vi.stubGlobal('matchMedia', () => device)
  document.head.innerHTML = page.match(/<meta name="theme-color".*/g).join('')
  localStorage.clear()
  wear(null)
})
afterEach(async () => {
  await act(cleanup)
  vi.restoreAllMocks()
})

test('it starts like the device, and follows it', async () => {
  render(<LookButton />)
  screen.getByRole('button', { name: 'Switch to dark' })
  await act(() => setDevice(true))
  screen.getByRole('button', { name: 'Switch to light' })
  expect(root.dataset.look).toBe(undefined)
})

test('a flip is kept, and flipping back follows the device again', async () => {
  render(<LookButton />)
  press('Switch to dark')
  expect(root.dataset.look).toBe('dark')
  expect(recall('look')).toBe('dark')
  expect(bars()).toEqual(['not all', 'all'])
  // The device changing by itself, such as at night, does not undo the choice.
  await act(() => setDevice(true))
  await act(() => setDevice(false))
  expect(root.dataset.look).toBe('dark')
  press('Switch to light')
  expect(root.dataset.look).toBe(undefined)
  expect(localStorage.getItem('look')).toBe(null)
  expect(bars()).toEqual(['(prefers-color-scheme: light)', '(prefers-color-scheme: dark)'])
})

test('it still flips when the browser keeps nothing', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('refused')
  })
  render(<LookButton />)
  press('Switch to dark')
  expect(root.dataset.look).toBe('dark')
  press('Switch to light')
  expect(root.dataset.look).toBe(undefined)
})

test('other tabs go along', async () => {
  render(<LookButton />)
  localStorage.setItem('look', '"dark"')
  await act(() => dispatchEvent(new StorageEvent('storage', { key: 'look' })))
  expect(root.dataset.look).toBe('dark')
  screen.getByRole('button', { name: 'Switch to light' })
})

test('the page puts on the kept look before the app starts', () => {
  const early = page.match(/<script>([\s\S]*?)<\/script>/)[1]
  localStorage.setItem('look', '"dark"')
  new Function(early)()
  expect(root.dataset.look).toBe('dark')
  localStorage.setItem('look', '{')
  expect(new Function(early)).not.toThrow()
  expect(page.indexOf('<script>')).toBeLessThan(page.indexOf('type="module"'))
})
