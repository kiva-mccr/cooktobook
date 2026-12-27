# dropbox.js

Keeps the recipes in an Excel file in the user's own Dropbox. What each function must do is in services.js.

## Rules and pitfalls

- The app was once called CookToBook. A spreadsheet that still has that name is renamed when it is read. Its id stays the same, and devices know it by its id, also those with an older version of the app. A device that connects with an older version finds it in the list of files.
- After renaming, the file is read again. Its version is new then, so writing with what was read before could wipe out what another device wrote in between.
- When both names are taken, nothing is renamed or merged: each device stays with its file, and a new one takes the new name.
- Dropbox names our folder after the app when somebody first connects, and people can rename or move it. Files are reached inside it, so syncing goes on. Only `link()` needs its name, because Dropbox gives no link to it: it is wrong for a folder with another name.
- The app key is public by design. There is no secret, and none may be added.
- Signing in leaves the page and comes back to it, because phones handle that better than a second window. What is being typed is kept (see app.jsx).
- Dropbox lets us in until the user ends it. So the pass is a lasting key to our own folder: it stays in this browser, and is never put with the recipes.
- "sharing.write" is for sharing a book with friends (see friends.js).
- Every write names the version it replaces. Dropbox refuses it when another device was first.
- Nothing is loaded for Dropbox until it is used.
