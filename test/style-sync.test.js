// Purpose: people's own styles, their fonts and which style each book wears, on
// several devices, through a stand-in for Dropbox.
import { beforeEach, expect, test, vi } from 'vitest'
import { all, first } from '../src/app/books.js'
import { readSheet } from '../src/app/sheet.js'
import { device } from './data/device.js'
import { makeDropbox } from './data/dropbox.js'

let cloud
const kept = new Map() // the browser's own memory, which these devices share
beforeEach(() => {
  kept.clear()
  vi.stubGlobal('localStorage', {
    getItem: (name) => kept.get(name) ?? null,
    setItem: (name, value) => kept.set(name, value),
    removeItem: (name) => kept.delete(name),
  })
  cloud = makeDropbox()
  vi.stubGlobal('fetch', (...args) => cloud.fetch(...args))
})

const at = (minute) => new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString()
const style = (id, more) => ({
  id,
  name: `Style ${id}`,
  changed: at(1),
  letters: 'clear',
  size: 'medium',
  title: 'left',
  steps: 'circles',
  weights: 'bold',
  color: '#1a1a1a',
  units: { food: 'both', drink: 'both' },
  ...more,
})
const withFont = (id, ...files) => style(id, { font: { name: 'Mine', family: 'Mine', files, for: 'titles' } })
const sync = async (d) => {
  const { sheet } = await d.sync()
  await d.carryFonts(sheet)
}
async function some(n = 2) {
  const devices = []
  for (let i = 0; i < n; i++) devices.push(await device('dropbox'))
  await devices[0].add('Soup')
  for (const d of devices) await sync(d)
  return devices
}
const names = async (d) => (await d.load()).styles.map((s) => s.name)
const fonts = () => cloud.files.filter((f) => f.bytes && !f.trashed)
const settings = () => cloud.tab('Settings')

test('a style, its font and the book that wears it arrive on the other device', async () => {
  const [laptop, phone] = await some()
  const bytes = new Uint8Array([1, 2, 3, 250])
  const hash = await laptop.addFont(bytes)
  await laptop.save({ styles: [withFont('a', hash)], wears: { [first]: 'a', [all.id]: 'editorial' } })
  expect(await laptop.waiting()).toBe(1)
  await sync(laptop)
  expect(await laptop.waiting()).toBe(0)
  await sync(phone)
  expect(await phone.load()).toMatchObject({ styles: [withFont('a', hash)], wears: { [first]: 'a', [all.id]: 'editorial' } })
  expect([...(await phone.readFont(hash))]).toEqual([...bytes])
  expect(await phone.waiting()).toBe(0)
  const before = structuredClone(cloud.files)
  await sync(phone)
  await sync(laptop)
  expect(cloud.files).toEqual(before)
})

test('without fonts of their own, nobody asks for the folder', async () => {
  const [laptop] = await some()
  await laptop.save({ styles: [style('a')] })
  cloud.calls.length = 0
  await sync(laptop)
  expect(cloud.calls.filter((call) => call.includes('list_folder'))).toEqual([])
})

test('of a style changed on both sides the one saved last wins, and a changed one is not deleted', async () => {
  const [laptop, phone] = await some()
  await laptop.save({ styles: ['a', 'b', 'c', 'd'].map((id) => style(id)) })
  await sync(laptop)
  await sync(phone)
  await laptop.save({
    styles: [
      style('a', { name: 'Late', changed: at(9) }),
      style('b', { name: 'Early', changed: at(2) }),
      style('c', { name: 'Changed', changed: at(2) }),
    ],
  })
  await phone.save({ styles: [style('a', { name: 'Early', changed: at(2) }), style('b', { name: 'Later', changed: at(9) }), style('d')] })
  for (const d of [laptop, phone, laptop]) await sync(d)
  for (const d of [laptop, phone])
    expect((await d.load()).styles.map((s) => `${s.id} ${s.name}`).sort()).toEqual(['a Late', 'b Later', 'c Changed'])
})

test('two new styles with one name get names of their own, the same on both devices', async () => {
  const [laptop, phone] = await some()
  await laptop.save({ styles: [style('a', { name: 'My style' })] })
  await phone.save({ styles: [style('b', { name: 'My style' })] })
  for (const d of [laptop, phone, laptop, phone]) await sync(d)
  for (const d of [laptop, phone]) {
    expect((await names(d)).sort()).toEqual(['My style', 'My style 2'])
    expect((await d.load()).styles.find((s) => s.id === 'a').name).toBe('My style')
    expect(await d.waiting()).toBe(0)
  }
})

test('styles made in another order of parts, on both devices, settle at once', async () => {
  const [laptop, phone] = await some()
  const mixed = (id) => Object.fromEntries(Object.entries(style(id)).reverse())
  await laptop.save({ styles: [mixed('a')] })
  await phone.save({ styles: [mixed('b')] })
  for (const d of [laptop, phone, laptop]) await sync(d)
  const uploads = () => cloud.calls.filter((call) => call.includes('upload')).length
  const before = uploads()
  for (const d of [phone, laptop, phone, laptop]) await sync(d)
  expect(uploads()).toBe(before)
})

test('two styles given one name on two devices get names of their own again', async () => {
  const [laptop, phone] = await some()
  await laptop.save({ styles: [style('a'), style('b')] })
  await sync(laptop)
  await sync(phone)
  await laptop.save({ styles: [style('a', { name: 'Beach', changed: at(2) }), style('b')] })
  await phone.save({ styles: [style('a'), style('b', { name: 'Beach', changed: at(3) })] })
  for (const d of [laptop, phone, laptop]) await sync(d)
  for (const d of [laptop, phone]) expect((await names(d)).sort()).toEqual(['Beach', 'Beach 2'])
})

test('of two first choices for a book, the one synced last wins', async () => {
  const [laptop, phone] = await some()
  await phone.save({ wears: { [first]: 'kitchen-legible' } })
  await sync(phone)
  await laptop.save({ wears: { [first]: 'editorial' } })
  await sync(laptop)
  await sync(phone)
  for (const d of [laptop, phone]) expect((await d.load()).wears).toEqual({ [first]: 'editorial' })
})

test('which style a book wears: a new choice wins, and at a first meeting the spreadsheet does', async () => {
  const [laptop] = await some(1)
  await laptop.save({ wears: { [first]: 'editorial' } })
  await sync(laptop)
  const phone = await device('dropbox')
  await phone.save({ wears: { [first]: 'kitchen-legible', gone: 'editorial' } })
  await sync(phone)
  expect((await phone.load()).wears).toEqual({ [first]: 'editorial' })
  await phone.save({ wears: { [first]: 'kitchen-legible' } })
  await sync(phone)
  await sync(laptop)
  expect((await laptop.load()).wears).toEqual({ [first]: 'kitchen-legible' })
})

test('the style chosen before the app kept it with the recipes goes along too', async () => {
  const [laptop] = await some(1)
  kept.set('book', JSON.stringify({ style: 'editorial' }))
  kept.set('book all', JSON.stringify({ style: 'kitchen-legible' }))
  expect((await laptop.load()).wears).toEqual({ [first]: 'editorial' })
  await sync(laptop)
  expect(settings()).toContainEqual(expect.arrayContaining([`styleOf: ${first}`, 'editorial']))
})

test('a style that cannot be read stays as it is in the spreadsheet and on the device', async () => {
  const [laptop, phone] = await some()
  await laptop.save({ styles: [style('a')] })
  await sync(laptop)
  await sync(phone)
  const row = settings().find(([name]) => name === 'style: a')
  row[1] = JSON.stringify({ ...style('a'), sparkle: true })
  await phone.save({ styles: [] })
  await laptop.add('Pie')
  for (const d of [laptop, phone]) await sync(d)
  expect(
    settings()
      .filter(([name]) => name === 'style: a')
      .map((r) => r[1]),
  ).toEqual([row[1]])
  expect(await names(laptop)).toEqual(['Style a'])
})

test('a spreadsheet made by an app from before this takes no styles away', async () => {
  const [laptop] = await some(1)
  await laptop.save({ styles: [style('a')], wears: { [first]: 'a' } })
  await sync(laptop)
  const file = cloud.files.find((f) => f.tabs).tabs.find((t) => t.title === 'Settings')
  file.cells = file.cells.filter(([name]) => !/^(style|knows styles)/.test(name))
  await sync(laptop)
  expect(await laptop.load()).toMatchObject({ styles: [{ id: 'a' }], wears: { [first]: 'a' } })
  expect(settings().map(([name]) => name)).toEqual(expect.arrayContaining(['style: a', `styleOf: ${first}`, 'knows styles']))
})

test('a font that got lost online comes back, a damaged one is not kept, and unused ones go after a while', async () => {
  const [laptop, phone, tablet] = await some(3)
  const hash = await laptop.addFont(new Uint8Array([1, 2]))
  await laptop.save({ styles: [withFont('a', hash)] })
  await sync(laptop)
  fonts()[0].trashed = true
  await sync(phone)
  expect(await phone.readFont(hash)).toBe(undefined)
  await sync(laptop)
  await sync(phone)
  expect([...(await phone.readFont(hash))]).toEqual([1, 2])
  fonts()[0].bytes = new Uint8Array([6])
  await sync(tablet)
  expect(await tablet.readFont(hash)).toBe(undefined)

  cloud.files.push({ id: 'id:theirs', path: '/Fonts/Holiday.ttf', bytes: new Uint8Array([7]), old: true })
  await laptop.save({ styles: [] })
  await sync(laptop)
  expect(fonts()).toHaveLength(2)
  for (const file of fonts()) file.old = true
  await sync(laptop)
  expect(fonts().map((f) => f.path)).toEqual(['/Fonts/Holiday.ttf'])
})

test('the font of a style that only a printed binder still has is carried and kept', async () => {
  const [laptop, phone] = await some()
  const hash = await laptop.addFont(new Uint8Array([4]))
  const look = { style: withFont('a', hash), paper: 'a4', notes: [], sections: 'none' }
  await laptop.save({ binders: { [first]: { now: { look, sheets: {}, contents: true, indexes: true }, made: null, changed: at(3) } } })
  await sync(laptop)
  fonts()[0].old = true
  await sync(phone)
  expect(await phone.readFont(hash)).toBeTruthy()
  expect(fonts()).toHaveLength(1)
})

test('whatever three devices do, all end up with the same styles, and with the last of each', async () => {
  // More of them: SEEDS=100-200 npx vitest run test/style-sync.test.js
  const [low, high] = (process.env.SEEDS ?? '1-15').split('-').map(Number)
  for (let seed = low; seed <= high; seed++) {
    cloud = makeDropbox()
    let state = seed * 7919
    const roll = (n) => (state = (state * 48271) % 2147483647) % n
    const devices = await some(3)
    const last = new Map() // the newest edit of each style
    const deleted = new Set()
    for (let step = 1; step <= 25; step++) {
      const d = devices[roll(3)]
      const { styles, wears } = await d.load()
      const what = roll(8)
      if (what < 2) {
        const hash = await d.addFont(new Uint8Array([step]))
        await d.save({ styles: [...styles, { ...withFont(`s${step}`, hash), changed: at(step) }] })
        last.set(`s${step}`, at(step))
      } else if (what === 2 && styles.length) {
        const one = styles[roll(styles.length)]
        await d.save({ styles: styles.map((s) => (s === one ? { ...s, size: ['small', 'large'][step % 2], changed: at(step) } : s)) })
        last.set(one.id, at(step))
      } else if (what === 3 && styles.length) {
        const one = styles[roll(styles.length)]
        await d.save({ styles: styles.filter((s) => s !== one) })
        deleted.add(one.id)
      } else if (what === 4) await d.save({ wears: { ...wears, [first]: styles[0]?.id ?? 'editorial' } })
      else {
        if (!roll(3)) cloud.fail = (path, sent) => sent && !roll(2) && 'offline'
        await sync(d).catch(() => {})
        cloud.fail = null
      }
    }
    for (let round = 0; round < 3; round++) for (const d of devices) await sync(d)
    const ends = await Promise.all(
      devices.map(async (d) => {
        const { styles, wears } = await d.load()
        return { styles: Object.fromEntries(styles.map((s) => [s.id, s])), wears }
      }),
    )
    expect(ends[1], `seed ${seed}`).toEqual(ends[0])
    expect(ends[2], `seed ${seed}`).toEqual(ends[0])
    // Of a style that was also deleted, an edit from before that on another device may stay.
    for (const [id, changed] of last) if (!deleted.has(id)) expect(ends[0].styles[id]?.changed, `seed ${seed} ${id}`).toBe(changed)
    for (const { font } of Object.values(ends[0].styles))
      for (const d of devices) expect(await d.readFont(font.files[0]), `seed ${seed}`).toBeTruthy()
  }
}, 60000)

test('an empty spreadsheet has no styles', () => {
  expect(readSheet({ Recipes: [], Ingredients: [], Steps: [], Notes: [], Books: [], Settings: [] })).toMatchObject({
    styles: [],
    wears: {},
  })
})
