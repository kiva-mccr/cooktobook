# own-pages.jsx

A few real pages of someone's own book beside the print choices: the title, the contents, a chapter page, a recipe and the index.

## Rules and pitfalls

- The typesetter is 11 MB, so on a new device it is only fetched after a tap. Until then the sample page (`children`) shows, if the style has one.
- The whole book is typeset, or the page numbers would be wrong. That takes seconds, so only the latest choices are made, and the last pages stay in sight meanwhile.
- A choice made while pages are being made is made after them, so its timer may find it done already.
- `book` may be a new object at every render, so its text is compared.
