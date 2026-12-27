# store.js

Keeps recipes and the user's picked matches on the device.

## Rules and pitfalls

- The app was once called CookToBook. The databases keep that name, or everyone's recipes would seem gone.
- One record per recipe: { key, changed, books, book }, where `book` is the four lists of recipe.js holding just that recipe, and `books` is explained in books.js. `key` never changes and is unlike any other, also on other devices; the recipe id is only a readable name and two devices may both have a "banana-bread".
- Everything that belongs together is written in one transaction.
- `settings` holds the picked matches ("choices"), the list of books ("books": { id, name, changed }) and what is in each book's printed binder (see binder.js). The first book's binder is "binder", another's is "binder [id]". "styles" are the book styles people made (src/book/style.js); their font files are in src/book/own-fonts.js. "wears" says which style each book is printed in, as { [book id]: name or id of the style }. "friends" are the addresses of friends' books, as { [token]: true }, and "shares" my books that friends can see, by book id (see friends.js). All are missing until there is something to keep. "drive" is what exchange.js remembers, and is gone when no online storage is connected.
- A save that depends on what is saved goes through update(), which reads and writes in one transaction.
- Raise the version number (in database.js) when the shape changes, and convert what people have saved.
