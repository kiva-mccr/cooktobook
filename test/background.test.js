// Purpose: checks what goes to the background worker and comes back, with the
// real worker file but a stand-in for the typesetter and for the worker itself.
import { beforeEach, expect, test, vi } from 'vitest'

vi.mock('../src/book/pdf.js', () => ({
  makePdf: vi.fn(),
  makePages: vi.fn(),
  makePicture: vi.fn(),
  familyOf: vi.fn(),
  memoryUsed: vi.fn(() => 0),
}))

let background
let workers
let hear
beforeEach(async () => {
  vi.resetAllMocks()
  vi.resetModules()
  workers = []
  vi.stubGlobal('addEventListener', (_, listener) => (hear = listener))
  // Messages are copied, as in a browser, so a function in one would fail.
  vi.stubGlobal(
    'Worker',
    class {
      constructor() {
        workers.push(this)
        vi.stubGlobal('postMessage', (data) => !this.gone && this.onmessage({ data: structuredClone(data) }))
        this.ready = import('../src/book/worker.js')
      }
      async postMessage(data) {
        const copy = structuredClone(data)
        await this.ready
        hear({ data: copy })
      }
      terminate() {
        this.gone = true
      }
    },
  )
  background = await import('../src/book/background.js')
})

test('hands over the work, and tells how far it is', async () => {
  const { makePdf } = await import('../src/book/pdf.js')
  makePdf.mockImplementation(async (book, options, onProgress) => (onProgress(0.5), new Uint8Array([book.n, options.n])))
  const seen = []
  expect([...(await background.makePdf({ n: 1 }, { n: 2 }, (share) => seen.push(share)))]).toEqual([1, 2])
  expect([...(await background.makePdf({ n: 3 }, { n: 4 }))]).toEqual([3, 4])
  expect(seen).toEqual([0.5])
  expect(workers.length).toBe(1)
})

test('a font problem keeps its words and the worker', async () => {
  const { familyOf } = await import('../src/book/pdf.js')
  const own = await import('../src/book/own-fonts.js')
  familyOf.mockRejectedValueOnce(new own.FontProblem('Not a font.')).mockResolvedValueOnce('Lobster')
  const error = await background.familyOf([new Uint8Array(1)]).catch((e) => e)
  expect([error instanceof own.FontProblem, error.message]).toEqual([true, 'Not a font.'])
  expect(await background.familyOf([new Uint8Array(1)])).toBe('Lobster')
  expect(workers.length).toBe(1)
})

test('a failure is only told to who asked, and the rest starts again in a new worker', async () => {
  const { makePages, makePdf } = await import('../src/book/pdf.js')
  makePages.mockRejectedValueOnce(new Error('offline'))
  makePdf.mockReturnValueOnce(new Promise(() => {})).mockResolvedValueOnce(7)
  const both = await Promise.allSettled([background.makePdf({}, {}), background.makePages({}, {})])
  expect([both[0].value, both[1].reason.message]).toEqual([7, 'offline'])
  expect([workers.length, workers[0].gone]).toEqual([2, true])
})

test('a worker that holds too much memory is replaced, but not before the PDF of the same pages', async () => {
  const { makePages, makePdf, memoryUsed } = await import('../src/book/pdf.js')
  makePages.mockResolvedValue([])
  makePdf.mockResolvedValue(7)
  memoryUsed.mockReturnValue(450e6)
  await background.makePages({}, {})
  await background.makePdf({}, {})
  expect(workers.length).toBe(1)
  await background.makePages({}, {})
  expect([workers.length, workers[0].gone]).toEqual([2, true])
  memoryUsed.mockReturnValue(2e9)
  await background.makePdf({}, {})
  await background.makePdf({}, {})
  expect(workers.length).toBe(3)
})

test('pages nobody waits for are dropped, but never other work', async () => {
  const { makePages, makePdf } = await import('../src/book/pdf.js')
  background.stopPages()
  makePages.mockReturnValue(new Promise(() => {}))
  makePdf.mockResolvedValue(7)
  background.makePages({}, {}, false)
  await vi.waitFor(() => expect(makePages).toHaveBeenCalled())
  const pdf = background.makePdf({}, {})
  background.stopPages()
  expect(workers.length).toBe(1)
  expect(await pdf).toBe(7)
  background.stopPages()
  expect(workers[0].gone).toBe(true)
  expect(await background.makePdf({}, {})).toBe(7)
  expect(workers.length).toBe(2)
})

test('a worker that dies is not waited for', async () => {
  const { makePdf } = await import('../src/book/pdf.js')
  makePdf.mockReturnValue(new Promise(() => {}))
  const waiting = background.makePdf({}, {}).catch((error) => error.message)
  await vi.waitFor(() => expect(makePdf).toHaveBeenCalled())
  workers[0].onerror({})
  expect(await waiting).toBe('The background worker stopped.')
})
