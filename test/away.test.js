// @vitest-environment jsdom
// Purpose: checks the address that a service sends people back to after signing in.
import { afterEach, expect, test, vi } from 'vitest'
import { home } from '../src/app/away.js'

afterEach(() => vi.unstubAllEnvs())

test.each(['/', '/cooktobook/'])('signing in comes back to the whole address of the app at %s', (path) => {
  vi.stubEnv('BASE_URL', './') // as in the published site
  history.replaceState(null, '', `${path}?code=1#places`)
  expect(home()).toBe(location.origin + path)
})
