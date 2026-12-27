# book.jsx

Choosing how the book looks, and making the PDF.

## Rules and pitfalls

- Beside the settings are pages of the book itself (own-pages.jsx). Until the 11 MB typesetter is there, that is a picture of a sample recipe. Make the pictures again with `npm run previews` when the book's design changes; a test reminds you.
- Every choice is remembered for each book. A new book starts with the choices made last in any book. A book keeps its look once it was printed, even if nothing was changed: its binder is in that look.
- Which style a book has is also kept with the recipes (`wears`) and synced. That one counts. Change it only when a style is chosen here, or the book is printed and has none yet: otherwise an old choice would undo one from another device.
- Units are not among them: until a book has its own, it follows the units chosen for every recipe (see units.jsx).
- Recipes left out are remembered, not those chosen, so that a new recipe is in. They are kept by key: a new recipe can get the id of a deleted one.
- A style someone made has no such picture, so nothing shows until then. `look.style` holds its id, and the PDF gets the whole style.
- Each picture file holds eight pages, one for each set of notes.
