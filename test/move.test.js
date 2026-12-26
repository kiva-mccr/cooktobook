// Purpose: moves the recipes from one service to another, with other devices
// still at the old one, and looks for ways to lose a recipe.
import { beforeEach, expect, test, vi } from 'vitest'
import { first } from '../src/app/books.js'
import { device, intro } from './data/device.js'
import { makeDropbox } from './data/dropbox.js'
import { makeGoogle } from './data/google.js'

let clouds
const reset = () => (clouds = { google: makeGoogle(), dropbox: makeDropbox() })
beforeEach(() => {
  reset()
  vi.stubGlobal('fetch', (url, ...rest) => clouds[new URL(url).hostname.endsWith('dropboxapi.com') ? 'dropbox' : 'google'].fetch(url, ...rest))
})

async function two(service, ...titles) {
  const [laptop, phone] = [await device(service), await device(service)]
  for (const title of titles) await laptop.add(title)
  await laptop.sync()
  await phone.sync()
  return [laptop, phone]
}
const offline = () => {
  throw new TypeError('Failed to fetch')
}
const ways = [['google', 'dropbox'], ['dropbox', 'google']]
const all = async (devices, look) => {
  for (const d of devices) await look(d)
}

test.each(ways)('from %s to %s: everything goes along, and the other device stops, then follows', async (from, to) => {
  const [laptop, phone] = await two(from, 'Bread', 'Soup', 'Pie', 'Tea')
  await laptop.save({ books: [...(await laptop.load()).books, { id: 'x', name: 'Loaves', changed: '2026-02-01T00:00:00.000Z' }] })
  const cells = clouds[from].tab('Recipes')
  const at = cells[0].length
  cells[0][at] = 'Stars'
  cells.find((row) => row.includes('Pie'))[at] = 5
  // Not at the old place yet, on either device.
  await laptop.edit('Bread', { intro: 'Laptop' })
  await laptop.remove('Tea')
  await phone.edit('Soup', { intro: 'Phone' })
  await phone.remove('Pie')
  await phone.add('Cake')

  expect(await laptop.move(to)).toMatchObject({ told: true, count: { both: [] } })
  expect((await laptop.load()).drive.service).toBe(to)
  expect(clouds[to].tab('Recipes').find((row) => row.includes('Pie'))[at]).toBe(5)
  expect(await laptop.waiting()).toBe(0)

  const before = structuredClone(clouds[from].files)
  expect(await phone.sync()).toEqual({ moved: to })
  expect(clouds[from].files).toEqual(before)
  expect((await phone.load()).drive).toMatchObject({ service: from, moved: to })
  expect(await phone.titles()).toEqual(['Bread', 'Cake', 'Soup', 'Tea'])

  expect((await phone.follow(to)).count.both).toEqual([])
  await laptop.sync()
  await all([laptop, phone], async (d) => {
    expect(await d.titles()).toEqual(['Bread', 'Cake', 'Soup'])
    expect([await intro(d, 'Bread'), await intro(d, 'Soup')]).toEqual(['Laptop', 'Phone'])
    expect((await d.load()).books.map((b) => b.id)).toEqual([first, 'x'])
    expect((await d.load()).drive).toMatchObject({ service: to })
    expect((await d.load()).drive.moved).toBe(undefined)
  })
})

test.each(ways)('from %s to %s and back: what changed meanwhile is no clash', async (from, to) => {
  const [laptop, phone] = await two(from, 'Bread', 'Soup', 'Pie')
  await laptop.move(to)
  await laptop.edit('Bread', { intro: 'Two' })
  await laptop.remove('Pie')
  await laptop.sync()
  await phone.edit('Soup', { intro: 'Phone' })
  expect((await laptop.move(from)).count.both).toEqual([])
  expect(clouds[from].files).toHaveLength(1)
  // The phone never noticed.
  expect((await phone.sync()).count.both).toEqual([])
  await laptop.sync()
  await all([laptop, phone], async (d) => {
    expect(await d.titles()).toEqual(['Bread', 'Soup'])
    expect([await intro(d, 'Bread'), await intro(d, 'Soup')]).toEqual(['Two', 'Phone'])
  })
  // And there once more.
  await laptop.edit('Bread', { intro: 'Three' })
  expect((await laptop.move(to)).count.both).toEqual([])
  expect(await phone.sync()).toEqual({ moved: to })
  expect((await phone.follow(to)).count.both).toEqual([])
  expect(await intro(phone, 'Bread')).toBe('Three')
})

test.each(ways)('from %s to %s: an edit by hand in the old spreadsheet after the move is found when moving back', async (from, to) => {
  const [laptop] = await two(from, 'Bread', 'Soup')
  await laptop.move(to)
  clouds[from].edit('Recipes', ['Bread'], 'intro', 'By hand')
  await laptop.edit('Soup', { intro: 'Laptop' })
  expect((await laptop.move(from)).count.both).toEqual([])
  expect([await intro(laptop, 'Bread'), await intro(laptop, 'Soup')]).toEqual(['By hand', 'Laptop'])
})

test('a device can stay where it is, and join later', async () => {
  const [laptop, phone] = await two('google', 'Bread')
  await laptop.move('dropbox')
  await phone.sync()
  await phone.edit('Bread', { intro: 'Phone' })
  await phone.sync({ stay: true })
  expect((await phone.load()).drive.moved).toBe(undefined)
  expect(await phone.sync()).toMatchObject({ count: {} })
  await laptop.add('Tea')
  await laptop.sync()
  expect((await phone.move('dropbox')).count.both).toEqual([])
  await laptop.sync()
  await all([laptop, phone], async (d) => {
    expect(await d.titles()).toEqual(['Bread', 'Tea'])
    expect(await intro(d, 'Bread')).toBe('Phone')
  })
})

test('a move that breaks off anywhere can simply be done again', async () => {
  const breaks = [
    ['google', 'about'], ['google', 'batchGet'], ['google', ':batchUpdate'], ['dropbox', 'account'], ['dropbox', 'download'], ['dropbox', 'upload'],
    ['dropbox', 'after'], // written, but the answer never came
  ]
  for (const [service, part] of breaks) {
    reset()
    const [laptop, phone] = await two('google', 'Bread', 'Soup')
    await laptop.edit('Bread', { intro: 'Laptop' })
    await phone.edit('Soup', { intro: 'Phone' })
    if (part === 'after') clouds[service].after = offline
    else clouds[service].fail = (path) => path.includes(part) && 'offline'
    await expect(laptop.move('dropbox'), part).rejects.toThrow('Your changes are safe')
    expect((await laptop.load()).drive.service).toBe('google')
    clouds[service].fail = clouds[service].after = null
    await laptop.edit('Bread', { intro: 'Newer' })
    // The old place still works for the other device.
    expect((await phone.sync()).count.both).toEqual([])
    expect((await laptop.move('dropbox')).count.both, part).toEqual([])
    await phone.sync()
    expect((await phone.follow('dropbox')).count.both, part).toEqual([])
    await all([laptop, phone], async (d) => {
      expect(await d.titles()).toEqual(['Bread', 'Soup'])
      expect([await intro(d, 'Bread'), await intro(d, 'Soup')]).toEqual(['Newer', 'Phone'])
    })
  }
}, 20000)

test('when the old spreadsheet cannot be told, the move is done and it is said so', async () => {
  const [laptop, phone] = await two('google', 'Bread')
  clouds.google.fail = (path) => path.includes('batchUpdate') && 'offline'
  expect(await laptop.move('dropbox')).toMatchObject({ told: false })
  clouds.google.fail = null
  expect((await laptop.load()).drive.service).toBe('dropbox')
  // The other device goes on there. Connected by hand, nothing is lost or doubled.
  await phone.edit('Bread', { intro: 'Phone' })
  await phone.sync()
  await phone.move('dropbox')
  await laptop.sync()
  await all([laptop, phone], async (d) => {
    expect(await d.titles()).toEqual(['Bread'])
    expect(await intro(d, 'Bread')).toBe('Phone')
  })
})

test('another device that saves at the old place during the move is not forgotten', async () => {
  const [laptop, phone] = await two('google', 'Bread', 'Soup')
  await phone.edit('Soup', { intro: 'Phone' })
  await phone.add('Tea')
  clouds.dropbox.after = async () => {
    clouds.dropbox.after = null
    await phone.sync()
  }
  expect(await laptop.move('dropbox')).toMatchObject({ told: true, count: { both: [] } })
  expect(await laptop.titles()).toEqual(['Bread', 'Soup', 'Tea'])
  expect(await intro(laptop, 'Soup')).toBe('Phone')
  expect(await phone.sync()).toEqual({ moved: 'dropbox' })
})

test('joining recipes that are already there keeps both sides', async () => {
  const [laptop] = await two('google', 'Bread', 'Soup')
  const [tablet] = await two('dropbox', 'Bread', 'Cake')
  await laptop.move('dropbox')
  await tablet.sync()
  await all([laptop, tablet], async (d) => expect((await d.titles()).sort()).toEqual(['Bread', 'Bread', 'Cake', 'Soup']))
})

test('the wrong account is said so, and nothing is made there', async () => {
  const [laptop, phone] = await two('google', 'Bread')
  await laptop.move('dropbox')
  await phone.sync()
  clouds.dropbox = makeDropbox('other@example.com')
  await expect(phone.follow('dropbox')).rejects.toThrow('not in the Dropbox of other@example.com')
  expect(clouds.dropbox.files).toEqual([])
  expect((await phone.load()).drive.service).toBe('google')
})

test('a recipe that cannot be read at the old place stops the move', async () => {
  const [laptop] = await two('google', 'Bread')
  clouds.google.edit('Ingredients', ['1 cup flour'], 'grams', 'lots')
  await expect(laptop.move('dropbox')).rejects.toThrow('“Bread” cannot be read in the spreadsheet in your Google Drive')
  expect(clouds.dropbox.files).toEqual([])
})

test('whatever three devices do while the recipes move about, no edit is lost and all end up the same', async () => {
  const alone = []
  // More of them: SEEDS=100-200 npx vitest run test/move.test.js
  const [low, high] = (process.env.SEEDS ?? '1-20').split('-').map(Number)
  for (let seed = low; seed <= high; seed++) {
    reset()
    let state = seed * 7919
    const roll = (n) => (state = (state * 48271) % 2147483647) % n
    const devices = [await device('google'), await device('google'), await device('google')]
    const words = []
    const change = async (d) => {
      const word = `w${words.length}.`
      const titles = await d.titles()
      if (!titles.length || !roll(4)) await d.add(`R${words.length}`, { intro: word })
      else {
        const title = titles[roll(titles.length)]
        await d.edit(title, { intro: (await intro(d, title)) + word })
      }
      words.push(word)
    }
    // As the page does: follows when told that the recipes moved.
    const sync = async (d) => {
      let { moved } = await d.sync()
      for (let i = 0; moved && i < 3; i++) ({ moved } = await d.follow(moved))
    }
    const other = async (d) => ((await d.load()).drive?.service === 'dropbox' ? 'google' : 'dropbox')
    for (const d of devices) await sync(d)
    for (let step = 0; step < 25; step++) {
      const [a, b] = [devices[roll(3)], devices[roll(3)]]
      const what = roll(8)
      const cloud = clouds[roll(2) ? 'google' : 'dropbox']
      if (what < 3) await change(a)
      else if (what < 5) await sync(a)
      else if (what === 5) await a.move(await other(a))
      else if (what === 6 && a !== b) {
        cloud.before = async (path, sent) => {
          if (!sent) return
          cloud.before = null
          await change(b)
          await sync(b)
        }
        await a.move(await other(a)).catch((error) => {
          if (!/Try again/.test(error.message)) throw error
        })
      } else {
        cloud.after = async () => {
          cloud.after = null
          if (roll(2)) offline()
          await change(a)
        }
        await (roll(2) ? sync(a) : a.move(await other(a))).catch(() => {})
      }
      cloud.before = cloud.after = null
    }
    const together = async () => {
      for (let round = 0; round < 4; round++) for (const d of devices) await sync(d)
    }
    const where = async () => Promise.all(devices.map(async (d) => (await d.load()).drive.service))
    await together()
    // Google has no lock, so a note can get lost. Then that device is connected by hand.
    const [place] = await where()
    for (const [i, one] of (await where()).entries()) if (one !== place) alone.push(seed), await devices[i].move(place)
    await together()
    // Each device's own recipes hold every word that is not on another one.
    const texts = await Promise.all(devices.map(async (d) => (await d.load()).records.map((r) => `${r.key} ${r.book.recipes[0].intro}`).sort()))
    expect(words.filter((word) => !texts.flat().some((text) => text.includes(word))), `seed ${seed}`).toEqual([])
    expect(new Set(await where()).size, `seed ${seed}`).toBe(1)
    expect(texts[1], `seed ${seed}`).toEqual(texts[0])
    expect(texts[2], `seed ${seed}`).toEqual(texts[0])
  }
  expect(alone.length).toBeLessThan((high - low + 1) / 5)
}, 60000)
