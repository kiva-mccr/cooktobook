// Purpose: every code file has a note beside it, and every note a code file.
import { readdirSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { expect, test } from 'vitest'

const files = [
  ...['src', 'tools'].flatMap((folder) => readdirSync(folder, { recursive: true }).map((name) => `${folder}/${name}`)),
  ...readdirSync('.'),
]
const code = files.filter((name) => /\.(?:jsx?|css|typ)$/.test(name))
const notes = files.filter((name) => /\.(?:jsx?|css|typ)\.md$/.test(name))

test('every code file has a note, and no note is left behind', () => {
  expect(code.length).toBeGreaterThan(80)
  expect(notes.sort()).toEqual(code.map((name) => `${name}.md`).sort())
})

test.each(code)('%s says where its note is', (name) => {
  expect(readFileSync(name, 'utf8').split('\n')[0]).toContain(`Notes: ${basename(name)}.md`)
  expect(readFileSync(`${name}.md`, 'utf8')).toMatch(new RegExp(`^# ${basename(name).replaceAll('.', '\\.')}\n\n\\S`))
})
