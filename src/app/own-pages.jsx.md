# own-pages.jsx

A few real pages of someone's own book beside the print choices: the title, the contents, a chapter page, a recipe and the index.

## Rules and pitfalls

- The typesetter is 11 MB, so on a new device it is only fetched after a tap. Until then the sample page (`children`) shows, if the style has one.
- Setting the whole book takes seconds, so only the first recipe is set. A binder has no page numbers, so that is all it needs. A bound book then gets its lists from the whole book, and shows the last ones meanwhile.
- Only the latest choices are made, and the last pages stay in sight meanwhile. The whole book is given up when this closes, or the style maker would wait for it.
- A choice made while pages are being made is made after them, so its timer may find it done already.
- `book` may be a new object at every render, so its text is compared.
