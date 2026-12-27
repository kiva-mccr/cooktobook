# books.js

Which books there are, and which recipes are in them. A book is only a collection: the recipe itself is kept once, so a change shows in every book.

## Rules and pitfalls

- A recipe's record lists its books in `books`. Records from before there were several books have no list, and belong to the first book.
- `sorted` is when `books` last changed. It is apart from `changed`, so that ticking a book never counts as a newer text.
- A deleted book is only taken off the list of books. Its id stays in the records, so putting the book back also brings its recipes back. So never assume that an id in a record still exists.
- "All recipes" is not a saved book, but it can be printed like one. It shows up once there is more than one book, or a recipe that is in none.
