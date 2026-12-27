// Notes: books.js.md
export const idOf = (record) => record.book.recipes[0].id
export const titleOf = (record) => record.book.recipes[0].title

export const first = 'first'
export const all = { id: 'all', name: 'All recipes' }
export const usualName = 'Our recipes'

export const booksOf = (record) => record.books ?? [first]
export const isIn = (record, id) => id === all.id || booksOf(record).includes(id)
export const withBook = (record, id, on) => ({
  ...record,
  sorted: new Date().toISOString(),
  books: [...booksOf(record).filter((b) => b !== id), ...(on ? [id] : [])],
})

/** The books to choose from, with "All recipes" when it differs from the only book. */
export function shelfOf(books, records) {
  const plain = books.length === 1 && records.every((record) => isIn(record, books[0].id))
  return plain ? books : [...books, all]
}
