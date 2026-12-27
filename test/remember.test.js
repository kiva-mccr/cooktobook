// @vitest-environment jsdom
// Purpose: what the browser remembers beside the recipes, also when it refuses.
import { afterEach, expect, test, vi } from 'vitest'
import { recall, remember } from '../src/app/remember.js'

afterEach(() => (vi.restoreAllMocks(), localStorage.clear()))

test('keeps a value and forgets it', () => {
  remember('units', { food: 'grams' })
  expect(recall('units')).toEqual({ food: 'grams' })
  remember('units', null)
  expect(recall('units')).toBe(null)
  expect(localStorage).toHaveLength(0)
})

test('something damaged, or a browser that refuses, is nothing', () => {
  localStorage.setItem('units', '{')
  expect(recall('units')).toBe(null)
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('full')
  })
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked')
  })
  expect(() => remember('units', { food: 'cups' })).not.toThrow()
  expect(recall('units')).toBe(null)
})
