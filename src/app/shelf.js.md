# shelf.js

Changes to the books: which recipes are in them, their styles, and what is in their printed binders.

## Rules and pitfalls

- Everything goes through inTurn() and starts from what is saved by then, because another tab, or a quick second tap, may have changed it.
- `here` is the book that is open. An Undo runs later, so it must not count on anything else still being as it was.
