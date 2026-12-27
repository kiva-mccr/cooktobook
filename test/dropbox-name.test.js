// Purpose: spreadsheets in Dropbox that still have the app's old name get the
// new one, without losing a recipe or ending up with two files.
import { beforeEach, expect, test, vi } from 'vitest'
import { device, intro } from './data/device.js'
import { makeDropbox } from './data/dropbox.js'

const [oldName, newName] = ['/CookToBook recipes.xlsx', '/Crumbmark recipes.xlsx']
let cloud
let laptop
let phone
const names = () => cloud.files.map((f) => f.path)
const moves = () => cloud.calls.filter((call) => call.endsWith('move_v2')).length

beforeEach(async () => {
  cloud = makeDropbox()
  vi.stubGlobal('fetch', (...args) => cloud.fetch(...args))
  laptop = await device('dropbox')
  phone = await device('dropbox')
  await laptop.add('Bread')
  await laptop.sync()
  await phone.sync()
  // As it was before the app got its new name.
  cloud.files[0].path = oldName
  cloud.calls.length = 0
})

test('the file is renamed once, and connected devices stay with it', async () => {
  await laptop.edit('Bread', { intro: 'Laptop' })
  await phone.add('Soup')
  for (const d of [laptop, phone, laptop]) await d.sync()
  expect([names(), moves()]).toEqual([[newName], 1])
  for (const d of [laptop, phone]) {
    expect(await d.titles()).toEqual(['Bread', 'Soup'])
    expect(await intro(d, 'Bread')).toBe('Laptop')
    expect((await d.load()).drive.file).toBe(cloud.files[0].id)
  }
})

test('a device that connects for the first time renames it too', async () => {
  const tablet = await device('dropbox')
  await tablet.sync()
  expect([names(), await tablet.titles()]).toEqual([[newName], ['Bread']])
})

test.each(['before the rename', 'after the rename'])('what another device writes just %s is kept', async (when) => {
  await laptop.edit('Bread', { intro: 'Laptop' })
  await phone.add('Soup')
  const { fetch } = cloud
  let once = true
  cloud.fetch = async (url, options) => {
    if (!once || !url.endsWith('move_v2')) return fetch(url, options)
    once = false
    const other = async () => {
      // An older version of the app renames nothing.
      cloud.fail = (path) => path.endsWith('move_v2') && 409
      await phone.sync()
      cloud.fail = null
    }
    if (when === 'before the rename') await other()
    const answer = await fetch(url, options)
    if (when === 'after the rename') await other()
    return answer
  }
  await laptop.sync()
  for (const d of [phone, laptop, phone]) await d.sync()
  expect(names()).toEqual([newName])
  for (const d of [laptop, phone]) {
    expect(await d.titles()).toEqual(['Bread', 'Soup'])
    expect(await intro(d, 'Bread')).toBe('Laptop')
  }
})

test('what is typed in the spreadsheet by hand just before the rename is kept', async () => {
  await laptop.add('Soup')
  cloud.before = (path) => {
    if (!path.endsWith('move_v2')) return
    cloud.before = null
    cloud.edit('Recipes', ['Bread'], 'intro', 'By hand')
  }
  for (const d of [laptop, phone]) {
    await d.sync()
    expect([await d.titles(), await intro(d, 'Bread')]).toEqual([['Bread', 'Soup'], 'By hand'])
  }
})

test.each([409, 429, 503, 'offline'])('when it cannot be renamed (%s), syncing goes on and it is tried again', async (how) => {
  cloud.fail = (path) => path.endsWith('move_v2') && how
  await laptop.add('Soup')
  await laptop.sync()
  await phone.sync()
  expect([names(), await phone.titles()]).toEqual([[oldName], ['Bread', 'Soup']])
  cloud.fail = null
  await phone.sync()
  expect(names()).toEqual([newName])
})

test('a file with the new name that is already there is left alone', async () => {
  cloud.files.push({ id: 'id:other', path: newName, text: 'Not ours' })
  await laptop.add('Soup')
  await laptop.sync()
  await phone.sync()
  expect(names()).toEqual([oldName, newName])
  expect(cloud.files[1].text).toBe('Not ours')
  expect(await phone.titles()).toEqual(['Bread', 'Soup'])
})

test('a name that the user chose stays', async () => {
  cloud.files[0].path = '/Our recipes.xlsx'
  await laptop.sync()
  await (await device('dropbox')).sync()
  expect([names(), moves()]).toEqual([['/Our recipes.xlsx'], 0])
})
