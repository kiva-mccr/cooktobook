# database.js

Opens the stores that the browser keeps for the app (IndexedDB): recipes, fonts and friends' books.

## Rules and pitfalls

- All are at version 1. When the shape of one changes, it needs a version number of its own here, and what people have saved must be converted.
