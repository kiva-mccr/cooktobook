# backup.js

The "Save a backup" file, and putting such a file back.

## Rules and pitfalls

- The app was once called CookToBook. The file still says so in `app`, and must: older copies are known by it.
- Opening a copy never loses anything newer: of the same recipe the latest change wins, and a different recipe with the same name is added beside it.
- The books and what is in their binders go along; the latest change wins. If that part is damaged it is left out, and the recipes still open.
- Which books a recipe is in has its own date. A copy says nothing about books it does not know, so the recipe stays in those.
- Everyone's first book has the same id, so a copy from someone else must not rename yours.
- Version 1 had one book, with its binder in `binder`. It must still open.
- Version 3 added brands, and version 4 notes at the top of a recipe. Version 5 added book styles with their fonts (as base64), and version 6 swaps. Raise the version when an older app would lose or refuse something new. Version 7 added friends. The books that friends can see are left out: an old backup would bring back links that were turned off. Sync keeps those.
- The file comes from outside, so it is checked before anything is saved.
