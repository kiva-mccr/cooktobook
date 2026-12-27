// Purpose: books that friends share: the file, the link, and keeping both right
// with several devices.
import { beforeEach, expect, test, vi } from 'vitest'
import { makeCopy, mergeCopy, readCopy } from '../src/app/backup.js'
import { first } from '../src/app/books.js'
import { addressOf, look, makeFile, readFile, tidyToken, tokenOf } from '../src/app/friends.js'
import { newRecord } from '../src/app/store.js'
import { noChoices } from '../src/engine/check.js'
import { makeRecipe } from '../src/engine/recipe.js'
import { device } from './data/device.js'
import { makeDropbox } from './data/dropbox.js'

const url = 'https://www.dropbox.com/scl/fi/a1-b_2/soups-1f.json?rlkey=k3y&st=x&dl=0'
const token = 'dropbox.a1-b_2.soups-1f.json.k3y'
const record = (title, more) =>
  newRecord(makeRecipe({ title, ingredients: '1 cup flour\n1 tsp Diamond Crystal kosher salt', steps: 'Mix.', ...more }))
const story = (r, text) => (r.book.notes.push({ id: 'n', recipeId: r.book.recipes[0].id, on: null, kind: 'story', text }), r)

let dropbox
beforeEach(() => {
  dropbox = makeDropbox()
  vi.stubGlobal('fetch', (...request) => dropbox.fetch(...request))
})

test('a friends link leads only to a shared file at a known service', () => {
  expect(tokenOf(url)).toBe(token)
  expect(addressOf(token)).toBe('https://dl.dropboxusercontent.com/scl/fi/a1-b_2/soups-1f.json?rlkey=k3y&dl=1')
  expect(tidyToken(`${token}).`)).toBe(token)
  expect(encodeURIComponent(token)).toBe(token)
  for (const wrong of [
    'https://evil.example/scl/fi/a/b.json?rlkey=k',
    'https://www.dropbox.com/scl/fo/a/b?rlkey=k',
    'https://www.dropbox.com/scl/fi/a/b.json',
  ])
    expect(tokenOf(wrong)).toBe(null)
  for (const wrong of ['', 'dropbox.a.b', 'evil.a.b.json.k', 'dropbox.a/../b.json.k', 'dropbox.a.b?x=1.k', `x${token}`])
    expect(addressOf(wrong)).toBe(null)
})

test('the file has the recipes with their weights, and stories only when ticked', () => {
  const [bread, soup] = [story(record('Bread'), 'Our secret.'), record('Soup')]
  const text = makeFile('Family', [soup, bread], { by: 'Nora', stories: false })
  expect(text).toBe(makeFile('Family', [bread, soup], { by: 'Nora', stories: false }))
  expect(text).not.toContain('secret')
  expect(JSON.parse(text).app).toBe('CookToBook') // the old name, which every version knows
  expect(text).not.toContain(bread.key)
  expect(makeFile('Family', [bread], { by: '', stories: true })).toContain('secret')
  const book = readFile(text)
  expect(book).toMatchObject({ name: 'Family', by: 'Nora', unread: 0 })
  expect(book.recipes.map((r) => r.title).sort()).toEqual(['Bread', 'Soup'])
  expect(book.recipes[0].book.ingredients.map((i) => i.grams)).toEqual(bread.book.ingredients.map((i) => i.grams))
})

test('a damaged recipe is left out, and another file is refused', () => {
  const data = JSON.parse(makeFile('Family', [record('Bread'), record('Bread')], { by: '', stories: false }))
  data.recipes.push({ changed: 'x' }, null)
  const book = readFile(JSON.stringify(data))
  expect(book.recipes.map((r) => r.id).sort()).toEqual(['bread', 'bread.2'])
  expect(book.unread).toBe(2)
  for (const text of ['', '<html>', 'null', '{"app":"CookToBook"}', JSON.stringify({ ...data, name: 5 })])
    expect(() => readFile(text)).toThrow('not a shared book')
  expect(() => readFile(JSON.stringify({ ...data, version: 9 }))).toThrow('newer')
})

test('the shared book keeps up from every device, and turning it off ends it for all', async () => {
  const [laptop, phone] = [await device('dropbox'), await device('dropbox')]
  await laptop.add('Bread')
  await laptop.sync()
  await laptop.share(first, { by: 'Nora', stories: false })
  const { shares } = await laptop.load()
  const link = tokenOf(shares[first].url)
  expect((await look(link)).recipes.map((r) => r.title)).toEqual(['Bread'])
  await laptop.sync()
  await phone.sync()
  expect((await phone.load()).shares).toEqual(shares)

  await phone.add('Soup')
  await phone.sync()
  expect(await phone.publish()).toEqual([])
  expect((await look(link)).recipes.map((r) => r.title).sort()).toEqual(['Bread', 'Soup'])
  dropbox.calls = []
  await phone.publish()
  expect(dropbox.calls.filter((call) => /upload/.test(call))).toEqual([]) // Nothing new, nothing sent.

  await laptop.sync()
  await laptop.unshare(first)
  await expect(look(link)).rejects.toThrow('may have turned it off')
  // The phone does not know yet, and must not bring it back.
  expect(await phone.publish()).toEqual(['Our recipes'])
  await expect(look(link)).rejects.toThrow('may have turned it off')
  expect(dropbox.files.filter((f) => f.text && !f.trashed)).toEqual([])
  await laptop.sync()
  await phone.sync()
  expect([(await laptop.load()).shares, (await phone.load()).shares]).toEqual([{}, {}])
})

test('the link of a deleted book stops, and so does a link that nobody knows of', async () => {
  const laptop = await device('dropbox')
  await laptop.add('Bread')
  await laptop.save({ books: [...(await laptop.load()).books, { id: 'x', name: 'Loaves', changed: '2026-02-01T00:00:00.000Z' }] })
  await laptop.sync()
  await laptop.share('x', { by: '', stories: false })
  await laptop.share(first, { by: '', stories: false })
  const { shares, books } = await laptop.load()
  await laptop.save({ books: books.filter((b) => b.id !== 'x') })
  const add = (name, more) => dropbox.files.push({ id: `id:${name}`, path: `/Shared with friends/${name}`, text: 'x', ...more })
  add('lost-0123abcd.json', { old: true })
  add('new-0123abcd.json')
  add('my own list.json', { old: true })
  const live = () =>
    dropbox.files
      .filter((f) => f.text && !f.trashed)
      .map((f) =>
        f.path
          .split('/')
          .at(-1)
          .replace(/-[^-]*$/, ''),
      )
  await laptop.publish({ unsure: true })
  expect(live()).toContain('lost')
  await laptop.publish()
  expect(live()).toEqual(['our-recipes', 'new', 'my own list.json'])
  expect(Object.keys((await laptop.load()).shares)).toEqual([first])
  expect([...dropbox.links.keys()]).toEqual([shares[first].url])
})

test('two devices that share the same book end up with one link', async () => {
  const [laptop, phone] = [await device('dropbox'), await device('dropbox')]
  await laptop.add('Bread')
  await laptop.sync()
  await phone.sync()
  await laptop.share(first, { by: '', stories: false })
  await phone.share(first, { by: '', stories: false })
  await phone.sync()
  await laptop.sync()
  const { shares } = await phone.load()
  expect((await laptop.load()).shares).toEqual(shares)
  for (const file of dropbox.files) file.old = true
  await laptop.publish()
  expect(dropbox.files.filter((f) => f.text && !f.trashed).map((f) => f.id)).toEqual([shares[first].file])
})

test('stories that were unticked stay private, whatever another device changed or wrote', async () => {
  const [laptop, phone] = [await device('dropbox'), await device('dropbox')]
  await laptop.save({ records: [story(record('Bread'), 'Our secret.')] })
  await laptop.sync()
  await laptop.share(first, { by: 'Nora', stories: true })
  await laptop.sync()
  await phone.sync()
  const set = async (d, parts) => d.save({ shares: { [first]: { ...(await d.load()).shares[first], ...parts } } })
  const text = () => dropbox.files.find((f) => f.text).text
  expect(text()).toContain('secret')
  await set(phone, { by: 'Nora and Sam' })
  await set(laptop, { stories: false })
  for (const d of [laptop, phone, laptop]) (await d.sync(), await d.publish())
  expect((await phone.load()).shares[first]).toMatchObject({ by: 'Nora and Sam', stories: false })
  expect((await laptop.load()).shares).toEqual((await phone.load()).shares)
  expect(text()).not.toContain('secret')
  // What this device wrote earlier says nothing about what is there now.
  dropbox.files.find((f) => f.text).text = 'with a secret'
  await phone.publish()
  expect(text()).not.toContain('secret')
})

test('turned off on one device while the name was changed on another, it stays off', async () => {
  const [laptop, phone] = [await device('dropbox'), await device('dropbox')]
  await laptop.add('Bread')
  await laptop.sync()
  await laptop.share(first, { by: '', stories: false })
  await laptop.sync()
  await phone.sync()
  const { shares } = await phone.load()
  await phone.save({ shares: { [first]: { ...shares[first], by: 'Nora' } } })
  await laptop.unshare(first)
  for (const d of [laptop, phone, laptop]) await d.sync()
  expect([(await laptop.load()).shares, (await phone.load()).shares]).toEqual([{}, {}])
})

test('a spreadsheet made anew by an older app does not take friends and links away', async () => {
  const laptop = await device('dropbox')
  await laptop.add('Bread')
  await laptop.sync()
  await laptop.share(first, { by: '', stories: false })
  await laptop.save({ friends: { [token]: true } })
  await laptop.sync()
  const { friends, shares } = await laptop.load()
  const cells = dropbox.tab('Settings')
  cells.splice(0, cells.length, ...cells.filter(([name]) => !/friend|^share/.test(name)))
  await laptop.sync()
  expect(await laptop.load()).toMatchObject({ friends, shares })
  await laptop.add('Soup')
  await laptop.sync()
  expect(dropbox.tab('Settings').map(([name]) => name)).toContain(`friend: ${token}`)
})

test('when friends could not open the link, nothing stays shared', async () => {
  const laptop = await device('dropbox')
  await laptop.add('Bread')
  await laptop.sync()
  dropbox.visibility = 'team_only'
  await expect(laptop.share(first, { by: '', stories: false })).rejects.toThrow('Nothing is shared')
  expect((await laptop.load()).shares).toEqual({})
  expect(dropbox.files.filter((f) => f.text && !f.trashed)).toEqual([])
})

test('friends go along to other devices, also from before there were any', async () => {
  const [laptop, phone] = [await device('dropbox'), await device('dropbox')]
  await laptop.add('Bread')
  await laptop.sync()
  // What an older app remembered says nothing about friends.
  const { drive } = await laptop.load()
  for (const entry of [drive, ...drive.log])
    for (const seen of [entry.seen, entry.first]) if (seen) (delete seen.friends, delete seen.shares)
  await laptop.save({ drive })
  expect(await laptop.waiting()).toBe(0)
  await laptop.save({ friends: { [token]: true } })
  expect(await laptop.waiting()).toBe(1)
  await laptop.sync()
  await phone.sync()
  expect((await phone.load()).friends).toEqual({ [token]: true })
  await phone.save({ friends: {} })
  await phone.sync()
  await laptop.sync()
  expect((await laptop.load()).friends).toEqual({})
})

test('a friend or link in the spreadsheet that cannot be read stays there and is not used', async () => {
  const laptop = await device('dropbox')
  await laptop.add('Bread')
  await laptop.sync()
  const strange = [
    ['friend: newservice.x.y', true],
    [`share: ${first}`, '{"url":"https://evil.example"}'],
  ]
  dropbox.tab('Settings').push(...strange.map((row) => [...row]))
  await laptop.add('Soup')
  await laptop.sync()
  expect(await laptop.load()).toMatchObject({ friends: {}, shares: {} })
  for (const [name] of strange) expect(dropbox.tab('Settings').map(([cell]) => cell)).toContain(name)
  // A device that knows the link puts it right.
  await laptop.share(first, { by: '', stories: false })
  await laptop.sync()
  expect(dropbox.tab('Settings').filter(([cell]) => cell === `share: ${first}`)).toEqual([
    [`share: ${first}`, JSON.stringify((await laptop.load()).shares[first])],
  ])
})

test('a backup brings friends back, but not the links to my books', () => {
  const text = makeCopy({
    records: [record('Bread')],
    choices: noChoices,
    books: [],
    binders: {},
    friends: { [token]: true },
    shares: { x: {} },
  })
  expect(text).not.toContain('shares')
  const mine = { records: [], choices: noChoices, books: [], friends: { other: true } }
  expect(mergeCopy(readCopy(text), mine).friends).toEqual({ other: true, [token]: true })
  expect(readCopy(text.replaceAll(token, 'evil')).friends).toEqual({})
})
