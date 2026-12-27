// Purpose: syncs two devices through a stand-in for each service, and looks
// for ways to lose a recipe.
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { all, first, usualName } from '../src/app/books.js'
import { textOf } from '../src/app/merge.js'
import { readSheet, writeSheet } from '../src/app/sheet.js'
import { noChoices } from '../src/engine/check.js'
import { checkBook, makeRecipe } from '../src/engine/recipe.js'
import { device, intro } from './data/device.js'
import { makeDropbox } from './data/dropbox.js'
import { makeGoogle } from './data/google.js'
import { makeOneDrive } from './data/onedrive.js'

const kinds = [
  ['google', makeGoogle, false],
  ['dropbox', makeDropbox, true],
  ['onedrive', makeOneDrive, true],
  ['onedrive', () => makeOneDrive({ locks: false }), false],
]

// `locks`: whether the service refuses a write when the file has changed.
describe.each(kinds)('%s (%#)', (service, make, locks) => {
  let cloud
  beforeEach(() => {
    cloud = make()
    vi.stubGlobal('fetch', (...args) => cloud.fetch(...args))
  })

  async function two(...titles) {
    const [laptop, phone] = [await device(service), await device(service)]
    for (const title of titles) await laptop.add(title)
    await laptop.sync()
    await phone.sync()
    return [laptop, phone]
  }
  const lines = async (d, title) => (await d.get(title)).book.ingredients.map((l) => l.original)

  test('a second device gets everything, exactly as it was', async () => {
    const [laptop, phone] = [await device(service), await device(service)]
    await laptop.add('Pound cake', {
      ingredients: 'For the cake:\n1/3 cup butter, melted\n2–3 eggs\n1 (14 oz) can milk\n= salt to taste\nFor the top:\n½ cup sugar',
      yield: '12',
      intro: '1/2',
    })
    const cake = await laptop.get('Pound cake')
    cake.book.notes.push(
      { id: 'n1', recipeId: cake.book.recipes[0].id, on: cake.book.ingredients[1].id, kind: 'tip', text: 'Use\ngood butter 🧈' },
      { id: 'n2', recipeId: cake.book.recipes[0].id, on: 'top', kind: 'story', text: 'From Grandpa' },
    )
    const choices = {
      picks: { 'my flour': 'bread flour' },
      own: [{ names: ['x (my own weight)'], grams: 130.5, amount: 1, unit: 'cup', liquid: true }],
    }
    const books = [
      { id: first, name: 'Family', changed: '2026-01-01T00:00:00.000Z' },
      { id: 'x', name: 'Cocktails', changed: '2026-01-01T00:00:00.000Z' },
    ]
    await laptop.save({ records: [{ ...cake, books: ['x', first] }], choices, books })
    await laptop.sync()
    expect((await phone.sync()).count).toMatchObject({ added: 1 })
    const [a, b] = [await laptop.load(), await phone.load()]
    expect(b.records).toEqual(a.records)
    expect([b.choices, b.books]).toEqual([choices, books])
    expect([await laptop.waiting(), await phone.waiting()]).toEqual([0, 0])
    expect(cloud.files).toHaveLength(1)
  })

  test('nothing is written when nothing changed', async () => {
    const [laptop, phone] = await two('Bread', 'Soup')
    cloud.calls.length = 0
    await laptop.sync()
    await phone.sync()
    await laptop.sync()
    expect(cloud.calls.filter((call) => call.startsWith('POST'))).toEqual([])
  })

  test('changes, new recipes and deletions go both ways', async () => {
    const [laptop, phone] = await two('Bread', 'Soup', 'Pie')
    await laptop.edit('Bread', { intro: 'From the laptop' })
    await phone.edit('Soup', { intro: 'From the phone' })
    await phone.add('Tea')
    await phone.remove('Pie')
    expect(await phone.waiting()).toBe(3)
    await phone.sync()
    await laptop.sync()
    await phone.sync()
    for (const d of [laptop, phone]) {
      expect(await d.titles()).toEqual(['Bread', 'Soup', 'Tea'])
      expect([await intro(d, 'Bread'), await intro(d, 'Soup')]).toEqual(['From the laptop', 'From the phone'])
    }
  })

  test('changed on both: both versions are kept, on both devices, once', async () => {
    const [laptop, phone] = await two('Bread')
    const bread = await laptop.get('Bread')
    bread.book.notes = ['top', null].map((on, i) => ({ id: `n${i}`, recipeId: bread.book.recipes[0].id, on, kind: 'tip', text: `${on}` }))
    await laptop.save({ records: [bread] })
    await laptop.edit('Bread', { intro: 'Laptop' })
    await phone.edit('Bread', { intro: 'Phone' })
    await laptop.sync()
    expect((await phone.sync()).count.both).toEqual(['Bread'])
    expect((await phone.get('Bread (other version)')).book.notes.map((n) => n.on)).toEqual(['top', null])
    await laptop.sync()
    await phone.sync()
    for (const d of [laptop, phone]) {
      expect(await d.titles()).toEqual(['Bread', 'Bread (other version)'])
      expect([await intro(d, 'Bread'), await intro(d, 'Bread (other version)')]).toEqual(['Phone', 'Laptop'])
      const book = (await d.load()).records.flatMap((r) => r.book)
      const whole = Object.fromEntries(['recipes', 'ingredients', 'steps', 'notes'].map((list) => [list, book.flatMap((b) => b[list])]))
      expect(checkBook(whole)).toEqual([])
    }
  })

  test('the same change on both is no clash, and a change wins over a deletion', async () => {
    const [laptop, phone] = await two('Bread', 'Soup', 'Pie', 'Tea')
    for (const d of [laptop, phone]) await d.edit('Bread', { intro: 'Same' })
    await laptop.remove('Soup')
    await phone.edit('Soup', { intro: 'Keep me' })
    await laptop.edit('Pie', { intro: 'Keep me' })
    await phone.remove('Pie')
    for (const d of [laptop, phone, laptop]) expect((await d.sync()).count.both).toEqual([])
    for (const d of [laptop, phone]) expect(await d.titles()).toEqual(['Bread', 'Pie', 'Soup', 'Tea'])
  })

  test('ticking a book here and editing the text there are both kept', async () => {
    const [laptop, phone] = await two('Bread')
    await laptop.save({
      books: [...(await laptop.load()).books, { id: 'x', name: 'Loaves', changed: '2026-02-01T00:00:00.000Z' }],
      records: [{ ...(await laptop.get('Bread')), books: [first, 'x'], sorted: '2026-02-01T00:00:00.000Z' }],
    })
    await phone.edit('Bread', { intro: 'Phone' })
    for (const d of [laptop, phone, laptop]) expect((await d.sync()).count.both).toEqual([])
    for (const d of [laptop, phone]) {
      expect(await d.get('Bread')).toMatchObject({ books: [first, 'x'], book: { recipes: [{ intro: 'Phone' }] } })
      expect((await d.load()).books.map((b) => b.name)).toEqual([usualName, 'Loaves'])
    }
  })

  test('two recipes with the same name stay two', async () => {
    const [laptop, phone] = await two('Soup')
    await laptop.add('Bread', { intro: 'A' })
    await phone.add('Bread', { intro: 'B' })
    for (const d of [laptop, phone, laptop, phone]) await d.sync()
    for (const d of [laptop, phone]) {
      const breads = (await d.load()).records.filter((r) => r.book.recipes[0].title === 'Bread')
      expect(new Set(breads.map((r) => r.book.recipes[0].id)).size).toBe(2)
      expect(breads.every((r) => r.book.ingredients.length === 2 && !checkBook(r.book).length)).toBe(true)
    }
    cloud.calls.length = 0
    for (const d of [laptop, phone]) await d.sync()
    expect(cloud.calls.filter((call) => call.startsWith('POST'))).toEqual([])
  })

  test('a write that another device wrote over is sent again', async () => {
    const [laptop, phone] = await two('Bread', 'Soup')
    await phone.edit('Soup', { intro: 'Phone' })
    await laptop.edit('Bread', { intro: 'Laptop' })
    await laptop.add('Tea')
    // The laptop syncs whole after the phone has read, and before it writes.
    cloud.before = async (path, sent) => {
      if (!sent) return
      cloud.before = null
      await laptop.sync()
    }
    await phone.sync()
    if (!locks) expect(cloud.tab('Recipes').flat()).not.toContain('Tea') // The others refuse it, so we look again.
    for (const d of [laptop, phone]) expect((await d.sync()).count.both).toEqual([])
    for (const d of [laptop, phone]) {
      expect(await d.titles()).toEqual(['Bread', 'Soup', 'Tea'])
      expect([await intro(d, 'Bread'), await intro(d, 'Soup')]).toEqual(['Laptop', 'Phone'])
    }
  })

  test('what is typed while a sync is busy is not lost', async () => {
    const [laptop, phone] = await two('Bread', 'Soup')
    await phone.edit('Soup', { intro: 'Phone' })
    await phone.sync()
    await laptop.edit('Bread', { intro: 'One' })
    cloud.after = async () => {
      cloud.after = null
      await laptop.edit('Bread', { intro: 'Two' })
      await laptop.edit('Soup', { intro: 'Laptop' })
      await laptop.add('Tea')
    }
    await laptop.sync()
    expect([await intro(laptop, 'Bread'), await intro(laptop, 'Soup')]).toEqual(['Two', 'Laptop'])
    expect((await laptop.sync()).count.both).toEqual(['Soup']) // and Bread is no clash
    await phone.sync()
    expect(await phone.titles()).toEqual(['Bread', 'Soup', 'Soup (other version)', 'Tea'])
    expect(await intro(phone, 'Bread')).toBe('Two')
  })

  test('a sync that breaks off anywhere can simply be done again', async () => {
    const [laptop, phone] = await two('Bread', 'Soup')
    await laptop.edit('Bread', { intro: 'Laptop' })
    await laptop.sync()
    await phone.edit('Bread', { intro: 'Phone' })
    await phone.edit('Soup', { intro: 'Phone' })
    for (const [part, how] of {
      google: [
        ['about', 'offline'],
        ['/files', 503],
        ['batchGet', 429],
        [':batchUpdate', 'offline'],
      ],
      dropbox: [
        ['account', 'offline'],
        ['download', 503],
        ['download', 429],
        ['upload', 'offline'],
        ['upload', 503],
      ],
      onedrive: [
        ['children', 'offline'],
        ['children', 429],
        ['download', 'offline'],
        ['download', 503],
        ['content', 'offline'],
        ['content', 423],
        ['content', 503],
      ],
    }[service]) {
      cloud.fail = (path) => path.includes(part) && how
      await expect(phone.sync()).rejects.toThrow('Your changes are safe')
      expect(await phone.titles()).toEqual(['Bread', 'Soup'])
    }
    cloud.fail = null
    // Written, but the answer never came.
    cloud.after = () => {
      cloud.after = null
      throw new TypeError('Failed to fetch')
    }
    await expect(phone.sync()).rejects.toThrow('Your changes are safe')
    for (const d of [phone, laptop, phone]) await d.sync()
    for (const d of [laptop, phone]) expect(await d.titles()).toEqual(['Bread', 'Bread (other version)', 'Soup'])
  })

  test('edits made in the spreadsheet by hand arrive, and lines are read again', async () => {
    const [laptop, phone] = await two('Bread', 'Soup')
    cloud.edit('Recipes', ['Bread'], 'intro', 'By hand')
    cloud.edit('Ingredients', ['1 cup flour', 'bread'], 'original', '2 cups flour')
    const cells = cloud.tab('Steps')
    cells.push([])
    cells.at(-1)[cells[0].indexOf('recipeId')] = 'bread'
    cells.at(-1)[cells[0].indexOf('text')] = 'Bake.'
    const recipes = cloud.tab('Recipes')
    recipes.push([])
    recipes.at(-1)[recipes[0].indexOf('title')] = 'Tea'
    await laptop.sync()
    await phone.sync()
    for (const d of [laptop, phone]) {
      expect(await d.titles()).toEqual(['Bread', 'Soup', 'Tea'])
      const { book } = await d.get('Bread')
      expect([book.recipes[0].intro, book.steps.map((s) => s.text)]).toEqual(['By hand', ['Mix.', 'Bake.']])
      expect(book.ingredients[0]).toMatchObject({ original: '2 cups flour', quantity: 2, grams: 240 })
    }
    cloud.edit('Recipes', ['Bread'], 'measures', 'metric')
    await laptop.sync()
    expect((await laptop.get('Bread')).book.ingredients[0].grams).toBeCloseTo((240 / 236.588) * 250, 0)
  })

  test('brands and drinks go to the other device, and food can be made a drink by hand', async () => {
    const [laptop, phone] = [await device(service), await device(service)]
    const brands = { Tanqueray: true, Kadota: false }
    await laptop.add('Negroni', { kind: 'drink', ingredients: '1 oz Tanqueray gin\n4 oz blackberries' })
    await laptop.add('Spritz', { ingredients: '3 oz prosecco' })
    await laptop.save({ choices: { ...noChoices, brands } })
    await laptop.sync()
    await phone.sync()
    expect((await phone.get('Negroni')).book).toEqual((await laptop.get('Negroni')).book)
    expect((await phone.get('Negroni')).book.ingredients[0]).toMatchObject({ brand: 'Tanqueray', status: 'poured', grams: null })
    expect((await phone.load()).choices.brands).toEqual(brands)
    expect([await laptop.waiting(), await phone.waiting()]).toEqual([0, 0])

    // Each device says something else about a brand, and both count.
    await phone.save({ choices: { ...noChoices, brands: { ...brands, Kadota: true } } })
    await laptop.save({ choices: { ...noChoices, brands: { ...brands, Maldon: true } } })
    expect(await phone.waiting()).toBe(1)
    for (const d of [phone, laptop, phone]) await d.sync()
    for (const d of [laptop, phone]) expect((await d.load()).choices.brands).toEqual({ Tanqueray: true, Kadota: true, Maldon: true })

    cloud.edit('Recipes', ['Spritz'], 'kind', 'drink')
    await laptop.sync()
    expect((await laptop.get('Spritz')).book.ingredients[0]).toMatchObject({ status: 'poured', grams: null })
    cloud.edit('Recipes', ['Spritz'], 'kind', '')
    await laptop.sync()
    expect((await laptop.get('Spritz')).book.ingredients[0].status).not.toBe('poured')
  })

  test('a recipe from before there were drinks and brands is the same as one with none', () => {
    const book = makeRecipe({ title: 'Bread', ingredients: '1 cup flour' })
    const { kind, ...recipe } = book.recipes[0]
    const old = { ...book, recipes: [recipe], ingredients: book.ingredients.map(({ brand, ...line }) => line) }
    expect([kind, textOf({ book: old })]).toEqual(['food', textOf({ book })])
  })

  test('columns people add stay beside their row', async () => {
    const [laptop, phone] = await two('Bread', 'Soup', 'Pie')
    const cells = cloud.tab('Recipes')
    const at = cells[0].length
    cells[0][at] = 'My stars'
    cells.find((row) => row.includes('Pie'))[at] = 5
    cells.find((row) => row.includes('Soup'))[at + 1] = 'no heading here'
    await phone.remove('Bread')
    await phone.sync()
    await laptop.sync()
    const now = cloud.tab('Recipes')
    expect(now.find((row) => row.includes('Pie'))[at]).toBe(5)
    expect(now.find((row) => row.includes('Soup'))[at + 1]).toBe('no heading here')
    expect(now.filter((row) => row.some((cell) => cell !== ''))).toHaveLength(3)
  })

  test('damage in the spreadsheet stops the sync in plain words, or this device’s recipe is kept', async () => {
    const [laptop, phone] = await two('Bread', 'Soup')
    const good = structuredClone(cloud.files[0].tabs)
    const breaks = async (change, words) => {
      cloud.files[0].tabs = structuredClone(good)
      change(Object.fromEntries(cloud.files[0].tabs.map((t) => [t.title, t.cells])), cloud.files[0])
      await expect(laptop.sync()).rejects.toThrow(words)
      expect(await laptop.titles()).toEqual(['Bread', 'Soup'])
    }
    await breaks((_, file) => file.tabs.splice(2, 1), 'The tab “Steps” is missing')
    await breaks((tabs) => (tabs.Ingredients[0][tabs.Ingredients[0].indexOf('section')] = 'part'), 'The heading “section” is missing')
    await breaks((tabs) => tabs.Settings.splice(0), '“Settings” tab')
    await breaks((tabs) => (tabs.Settings.find((r) => r[0] === 'format')[1] = 99), 'newer CookToBook')
    await breaks((tabs) => tabs.Recipes.push([...tabs.Recipes[1]]), 'twice')
    await breaks((tabs) => (tabs.Steps[1][tabs.Steps[0].indexOf('recipeId')] = 'bred'), 'lines for “bred”')
    await breaks((tabs) => (tabs.Steps[1][tabs.Steps[0].indexOf('recipeId')] = ''), 'does not say which recipe')

    cloud.files[0].tabs = structuredClone(good)
    // One bad cell: the recipe is left alone on both sides until it is mended.
    cloud.edit('Ingredients', ['1 cup flour', 'bread'], 'grams', 'lots')
    cloud.edit('Recipes', ['Bread'], 'intro', 'By hand')
    await phone.remove('Bread')
    const third = await device(service)
    for (const d of [laptop, phone, third]) expect((await d.sync()).count.unread).toEqual(['Bread'])
    expect((await laptop.get('Bread')).book.ingredients[0].grams).toBe(120)
    expect(await third.titles()).toEqual(['Soup'])
    expect([await laptop.waiting(), await phone.waiting()]).toEqual([0, 0])
    cloud.calls.length = 0
    await laptop.sync()
    expect(cloud.calls.filter((call) => call.startsWith('POST'))).toEqual([])
    cloud.edit('Ingredients', ['1 cup flour', 'bread'], 'grams', 125)
    for (const d of [laptop, phone, third]) {
      await d.sync()
      expect(await d.get('Bread')).toMatchObject({ book: { recipes: [{ intro: 'By hand' }] } })
      expect((await d.get('Bread')).book.ingredients[0].grams).toBe(125)
    }
  })

  test('asks before many recipes go, and an emptied spreadsheet is filled again', async () => {
    const names = ['A', 'B', 'C', 'D', 'E', 'F']
    const [laptop, phone] = await two(...names)
    const wipe = (tab) => cloud.tab(tab).splice(1)
    for (const tab of ['Recipes', 'Ingredients', 'Steps']) wipe(tab)
    expect(await laptop.sync()).toEqual({ many: 6 })
    expect(await laptop.titles()).toEqual(names)
    await laptop.sync({ missing: 'keep' })
    await phone.sync()
    for (const d of [laptop, phone]) expect(await d.titles()).toEqual(names)
    expect(await lines(phone, 'A')).toEqual(['1 cup flour', '2 eggs'])

    wipe('Ingredients')
    expect(await laptop.sync()).toEqual({ many: 6 })
    await laptop.sync({ missing: 'keep' })
    expect(await lines(laptop, 'A')).toEqual(['1 cup flour', '2 eggs'])

    for (const { cells } of cloud.files[0].tabs) cells.splice(0)
    await laptop.sync()
    await phone.sync()
    for (const d of [laptop, phone]) expect(await d.titles()).toEqual(names)

    wipe('Recipes')
    await laptop.sync({ missing: 'take' })
    expect(await laptop.titles()).toEqual([])
  })

  test('a spreadsheet put in the bin is made anew, and nothing is lost', async () => {
    const [laptop, phone] = await two('Bread', 'Soup')
    cloud.files[0].trashed = true
    await laptop.sync()
    await phone.sync()
    expect(cloud.files).toHaveLength(2)
    for (const d of [laptop, phone]) expect(await d.titles()).toEqual(['Bread', 'Soup'])
  })

  test.runIf(service === 'google')('a new file that Google does not list yet is not made twice', async () => {
    const laptop = await device(service)
    await laptop.add('Bread')
    await laptop.sync()
    cloud.files[0].unlisted = true
    await laptop.sync()
    expect(cloud.files).toHaveLength(1)
  })

  test('at a first meeting, what is the same stays one and what differs is kept twice', async () => {
    const [laptop, phone] = [await device(service), await device(service)]
    for (const title of ['Bread', 'Soup']) await laptop.add(title)
    await phone.save({ records: (await laptop.load()).records })
    await phone.add('Tea')
    await phone.edit('Bread', { intro: 'Newer' })
    await laptop.sync()
    expect((await phone.sync()).count.both).toEqual(['Bread'])
    await laptop.sync()
    for (const d of [laptop, phone]) expect(await d.titles()).toEqual(['Bread', 'Bread (other version)', 'Soup', 'Tea'])
  })

  test('edits by hand between disconnecting and connecting again are kept', async () => {
    const [laptop] = await two('Bread')
    await laptop.save({ drive: null })
    cloud.edit('Recipes', ['Bread'], 'intro', 'By hand')
    await laptop.sync()
    expect([await intro(laptop, 'Bread'), await intro(laptop, 'Bread (other version)')]).toEqual(['', 'By hand'])
  })

  test('another account is refused', async () => {
    const [laptop] = await two('Bread')
    cloud.account = laptop.account = 'other@example.com'
    await expect(laptop.sync()).rejects.toThrow('connected to cook@example.com')
    expect(cloud.files).toHaveLength(1)
  })

  test('a large book and its printed binder fit in the cells', async () => {
    const { wholeBinder } = await import('../src/app/binder.js')
    const laptop = await device(service)
    for (let i = 0; i < 80; i++)
      await laptop.add(`Recipe ${i}`, {
        ingredients: '1 cup flour\n'.repeat(20),
        steps: 'Stir it well, and then some more. 🍞\n'.repeat(12),
      })
    const look = { style: 'editorial', paper: 'a4', notes: [] }
    const binder = { now: wholeBinder((await laptop.load()).records, look), made: null, changed: '2026-03-01T00:00:00.000Z' }
    await laptop.save({ binders: { [first]: binder, [all.id]: binder } })
    await laptop.sync()
    const phone = await device(service)
    await phone.sync()
    expect((await phone.load()).binders).toEqual({ [first]: binder, [all.id]: binder })
    expect(cloud.tab('Ingredients').length).toBeGreaterThan(1600)
  }, 30000)

  test('a newer app’s extra column survives a sync by this one', () => {
    const record = {
      key: 'k',
      changed: '2026-01-01T00:00:00.000Z',
      books: [first],
      book: makeRecipe({ title: 'Negroni', ingredients: '1 oz gin' }),
    }
    const nothing = Object.fromEntries(['Recipes', 'Ingredients', 'Steps', 'Notes', 'Books', 'Settings'].map((name) => [name, []]))
    const tabs = writeSheet({ records: [record], choices: noChoices, books: [], binders: {} }, readSheet(nothing))
    tabs.Ingredients[0].push('glass')
    tabs.Ingredients[1].push('coupe')
    const sheet = readSheet(tabs)
    expect(sheet.records).toEqual([record])
    expect(writeSheet(sheet, sheet)).toEqual(tabs)
  })

  // Runs `work` after `d` has read the spreadsheet, and before it writes.
  async function late(d, work) {
    cloud.before = async (path, sent) => {
      if (!sent) return
      cloud.before = null
      await work()
    }
    await d.sync()
  }

  test('several writes that a slow device wrote over are all sent again', async () => {
    const [laptop, phone] = await two('Bread', 'Soup')
    await phone.edit('Soup', { intro: 'Phone' })
    await late(phone, async () => {
      await laptop.add('Tea')
      await laptop.edit('Bread', { intro: 'Laptop' })
      await laptop.sync()
      await laptop.add('Cake')
      await laptop.sync()
    })
    for (const d of [laptop, phone]) expect((await d.sync()).count.both).toEqual([])
    for (const d of [laptop, phone]) {
      expect(await d.titles()).toEqual(['Bread', 'Cake', 'Soup', 'Tea'])
      expect([await intro(d, 'Bread'), await intro(d, 'Soup')]).toEqual(['Laptop', 'Phone'])
    }
  })

  test('typing on after an answer that never came is no clash', async () => {
    const [laptop, phone] = await two('Bread', 'Soup')
    await phone.edit('Soup', { intro: 'Phone' })
    await phone.sync()
    await laptop.edit('Bread', { intro: 'One' })
    cloud.after = () => {
      cloud.after = null
      throw new TypeError('Failed to fetch')
    }
    await expect(laptop.sync()).rejects.toThrow()
    await laptop.edit('Bread', { intro: 'Two' })
    expect((await laptop.sync()).count.both).toEqual([])
    expect([await intro(laptop, 'Bread'), await intro(laptop, 'Soup')]).toEqual(['Two', 'Phone'])
  })

  test('a new id typed in the Recipes tab does not empty the recipe', async () => {
    const [laptop] = await two('Bread')
    cloud.edit('Recipes', ['Bread'], 'id', 'sourdough')
    await expect(laptop.sync()).rejects.toThrow('lines for “bread”')
    expect(await lines(laptop, 'Bread')).toHaveLength(2)
  })

  test('weights changed by hand: another salt, a typed weight, an emptied one, a blank', async () => {
    const [laptop, phone] = [await device(service), await device(service)]
    const { pick, reweigh, withSalts } = await import('../src/engine/check.js')
    await laptop.add('Brine', { ingredients: '1 cup kosher salt\n1 cup zork\n1 cup flour\n1 cup sugar' })
    const brine = await laptop.get('Brine')
    const [salt] = brine.book.ingredients
    brine.book.ingredients[0] = reweigh(salt, {
      measures: 'us',
      choices: pick(withSalts(noChoices, []), salt, 'diamond crystal kosher salt'),
    })
    await laptop.save({ records: [brine] })
    await laptop.sync()
    cloud.edit('Ingredients', ['1 cup zork'], 'grams', 99)
    cloud.edit('Ingredients', ['1 cup flour'], 'grams', '')
    cloud.edit('Ingredients', ['1 cup sugar'], 'grams', ' ')
    cloud.edit('Ingredients', ['1 cup kosher salt'], 'original', '1 cup table salt')
    await phone.sync()
    const got = (await phone.get('Brine')).book.ingredients.map((l) => [l.grams && Math.round(l.grams), l.match])
    expect(got).toEqual([
      [288, 'table salt'],
      [99, null],
      [null, null],
      [null, null],
    ])
  })

  test('a note typed in by hand needs only its recipe and text', async () => {
    const [laptop] = await two('Bread')
    const cells = cloud.tab('Notes')
    cells.push([])
    cells.at(-1)[cells[0].indexOf('recipeId')] = 'bread'
    cells.at(-1)[cells[0].indexOf('text')] = 'Let it rest'
    await laptop.sync()
    expect((await laptop.get('Bread')).book.notes).toMatchObject([{ kind: 'tip', on: null, text: 'Let it rest' }])
  })

  test('printed binders come and go with their book, and an unknown kind is left alone', async () => {
    const { wholeBinder } = await import('../src/app/binder.js')
    const [laptop, phone] = await two('Bread')
    const pages = wholeBinder((await laptop.load()).records, { style: 'editorial', paper: 'a4', notes: [] })
    const binder = { now: pages, made: null, changed: '2026-03-01T00:00:00.000Z' }
    const books = [...(await laptop.load()).books, { id: 'x', name: 'Loaves', changed: '2026-02-01T00:00:00.000Z' }]
    await laptop.save({ books, binders: { x: binder, [first]: binder } })
    for (const d of [laptop, phone]) await d.sync()
    expect(Object.keys((await phone.load()).binders)).toHaveLength(2)
    // Undone here; and the other one goes with its book.
    await phone.save({ books: books.slice(0, 1), binders: { x: null, [first]: null } })
    for (const d of [phone, laptop, phone]) await d.sync()
    for (const d of [laptop, phone]) expect([(await d.load()).binders, await d.waiting()]).toEqual([{}, 0])

    await laptop.save({ binders: { [first]: binder } })
    for (const d of [laptop, phone]) await d.sync()
    const settings = cloud.tab('Settings')
    const row = settings.find((r) => r[0] === `binder ${first}`)
    row.splice(1, row.length, '{"newer":true}')
    await phone.edit('Bread', { intro: 'x' })
    await phone.sync()
    expect(cloud.tab('Settings').find((r) => r[0] === `binder ${first}`)[1]).toBe('{"newer":true}')
    expect((await phone.load()).binders).toEqual({ [first]: binder })
  })

  test('a name you gave wins over the usual one', async () => {
    const [laptop, phone] = [await device(service), await device(service)]
    const named = [{ id: first, name: 'Grandma', changed: '1970-01-01T00:00:00.000Z' }]
    await laptop.add('Bread')
    await laptop.save({ books: named })
    await phone.add('Soup')
    for (const d of [laptop, phone, laptop]) await d.sync()
    for (const d of [laptop, phone]) expect((await d.load()).books).toEqual(named)
  })

  test.runIf(service === 'google')('added columns are not written when their rows stay, and a full Drive is said so', async () => {
    const [laptop] = await two('Bread', 'Soup')
    const cells = cloud.tab('Recipes')
    const at = cells[0].length
    cells[0][at] = 'Stars'
    cells[1][at] = 5
    await laptop.edit('Bread', { intro: 'x' })
    let sent
    cloud.before = (path, body) => void (sent = body ?? sent)
    await laptop.sync()
    const writes = sent.requests.map((r) => r.updateCells).filter(Boolean)
    expect(
      writes.every(
        ({ range, rows }) => range.startColumnIndex === 0 && rows.every((r) => r.values.length <= (range.endColumnIndex ?? Infinity)),
      ),
    ).toBe(true)
    expect(cloud.tab('Recipes')[1][at]).toBe(5)

    vi.stubGlobal('fetch', async () => ({
      ok: false,
      status: 403,
      json: async () => ({ error: { errors: [{ reason: 'storageQuotaExceeded' }] } }),
    }))
    await expect(laptop.sync()).rejects.toThrow('Drive is full')
  })

  test('whatever three devices do in whatever order, no edit is lost and all end up the same', async () => {
    for (let seed = 1; seed <= 12; seed++) {
      cloud = make()
      vi.stubGlobal('fetch', (...args) => cloud.fetch(...args))
      let state = seed
      const roll = (n) => (state = (state * 48271) % 2147483647) % n
      const devices = [await device(service), await device(service), await device(service)]
      const words = []
      const change = async (d) => {
        const word = `w${words.length}.`
        const titles = await d.titles()
        if (!titles.length || !roll(4)) await d.add(`R${words.length}`, { intro: word })
        else {
          // Every edit adds a word, so a word that is nowhere any more was lost.
          const title = titles[roll(titles.length)]
          await d.edit(title, { intro: (await intro(d, title)) + word })
        }
        words.push(word)
      }
      for (let step = 0; step < 25; step++) {
        const [a, b] = [devices[roll(3)], devices[roll(3)]]
        const what = roll(6)
        if (what < 3) await change(a)
        else if (what === 3) await a.sync()
        else if (what === 4 && a !== b) await late(a, async () => (await change(b), await b.sync()))
        else {
          cloud.after = async () => {
            cloud.after = null
            if (roll(2)) throw new TypeError('Failed to fetch')
            await change(a)
          }
          await a.sync().catch(() => {})
        }
        cloud.before = cloud.after = null
      }
      for (let round = 0; round < 3; round++) for (const d of devices) await d.sync()
      const all_ = await Promise.all(
        devices.map(async (d) => (await d.load()).records.map((r) => `${r.key} ${r.book.recipes[0].id} ${r.book.recipes[0].intro}`).sort()),
      )
      expect(all_[1], `seed ${seed}`).toEqual(all_[0])
      expect(all_[2], `seed ${seed}`).toEqual(all_[0])
      expect(
        words.filter((word) => !all_[0].some((text) => text.includes(word))),
        `seed ${seed}`,
      ).toEqual([])
    }
  }, 30000)
})
