// Purpose: devices for the sync tests, each with a database of its own.
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { vi } from 'vitest'
import { makeRecipe, reviseRecipe, typedText } from '../../src/engine/recipe.js'

vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'an-id')
vi.stubEnv('VITE_DROPBOX_APP_KEY', 'a-key')
vi.stubEnv('VITE_ONEDRIVE_CLIENT_ID', 'an-id')
const passes = {
  google: { token: 'pass' },
  dropbox: { refresh: 'pass' },
  onedrive: { refresh: 'pass', until: Infinity, account: 'cook@example.com' },
}

// A device: its own database, and its own copy of the app.
export async function device(service) {
  const database = new IDBFactory()
  vi.resetModules()
  const store = await import('../../src/app/store.js')
  const { moveOnce, syncOnce, tellOld } = await import('../../src/app/exchange.js')
  const services = await import('../../src/app/services.js')
  const { waiting } = await import('../../src/app/merge.js')
  const { carryFonts } = await import('../../src/app/font-files.js')
  const { addFont, readFont } = await import('../../src/book/own-fonts.js')
  const friends = await import('../../src/app/friends.js')
  const here =
    (work) =>
    async (...args) => {
      vi.stubGlobal('indexedDB', database)
      return work(...args)
    }
  await here(store.load)()
  // `self.account`: they signed in with another one.
  const at = (id) => ({ service: services.serviceOf(id), pass: { ...passes[id], ...(self.account && { account: self.account }) } })
  const now = async () => (await self.load()).drive?.service ?? service
  const on = (work) =>
    here(async (...args) => {
      const { service: to, pass } = at(await now())
      return work(to, pass, ...args)
    })
  const self = {
    share: on(friends.startShare),
    unshare: on(friends.stopShare),
    publish: on(friends.publish),
    carryFonts: on(carryFonts),
    addFont: here(addFont),
    readFont: here(readFont),
    load: here(store.load),
    save: here(store.save),
    sync: here(async (options) => {
      const { service: to, pass } = at(await now())
      return syncOnce(to, pass, options)
    }),
    follow: here((to, options) => syncOnce(at(to).service, at(to).pass, { follow: true, ...options })),
    tell: here((id) => tellOld(at(id).service, at(id).pass)),
    move: here(async (to, options) => moveOnce(at(await now()), at(to), options)),
    add: (title, more) =>
      self.save({ records: [store.newRecord(makeRecipe({ title, ingredients: '1 cup flour\n2 eggs', steps: 'Mix.', ...more }))] }),
    get: async (title) => (await self.load()).records.find((r) => r.book.recipes[0].title === title),
    edit: async (title, change) => {
      const record = await self.get(title)
      await self.save({ records: [store.changedRecord(record, reviseRecipe(record.book, { ...typedText(record.book), ...change }))] })
    },
    remove: async (title) => self.save({ gone: [(await self.get(title)).key] }),
    titles: async () => (await self.load()).records.map((r) => r.book.recipes[0].title).sort(),
    waiting: async () => {
      const data = await self.load()
      return waiting(data, data.drive)
    },
  }
  return self
}

export const intro = async (d, title) => (await d.get(title)).book.recipes[0].intro
