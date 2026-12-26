// Purpose: which books there are, and which recipes are in them. A book is only
// a collection: the recipe itself is kept once, so a change shows in every book.
//
// Rules and pitfalls:
// - A recipe's record lists its books in `books`. Records from before there were
//   several books have no list, and belong to the first book.
// - `sorted` is when `books` last changed. It is apart from `changed`, so that
//   ticking a book never counts as a newer text.
// - A deleted book is only taken off the list of books. Its id stays in the
//   records, so putting the book back also brings its recipes back. So never
//   assume that an id in a record still exists.
// - "All recipes" is not a saved book, but it can be printed like one. It shows
//   up once there is more than one book, or a recipe that is in none.
export const idOf = (record) => record.book.recipes[0].id
export const titleOf = (record) => record.book.recipes[0].title

export const first = 'first'
export const all = { id: 'all', name: 'All recipes' }
export const usualName = 'Our recipes'

export const booksOf = (record) => record.books ?? [first]
export const isIn = (record, id) => id === all.id || booksOf(record).includes(id)
export const withBook = (record, id, on) => ({ ...record, sorted: new Date().toISOString(), books: [...booksOf(record).filter((b) => b !== id), ...(on ? [id] : [])] })

/** The books to choose from, with "All recipes" when it differs from the only book. */
export function shelfOf(books, records) {
  const plain = books.length === 1 && records.every((record) => isIn(record, books[0].id))
  return plain ? books : [...books, all]
}
