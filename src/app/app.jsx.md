# app.jsx

Holds the recipes while the app is open, and shows the right screen.

## Rules and pitfalls

- The address after # is the screen, see place.js. What is brought in is in found.js, and changes to books, styles and binders are in shelf.js.
- Change the screen only after a save has worked. When it fails, whatever the user typed must still be there.
- Back always goes one level up, to the page named beside the arrow. It is not the browser's own back, which may lead out of the app. A recipe opened from another one goes back to that.
- Which book is open is not in the address. `mine` are its recipes, `records` all of them: ids and names must be unique in all books.
- Two tabs may be open. A draft is saved onto the latest records, keeping the notes and picks made in the other tab.
- Notes that came with a new recipe are not in its text. They are kept beside it, and the form shows them.
- What is being typed is kept in localStorage until it is saved, because phones close pages in the background.
