# dropbox.js

Keeps the recipes in an Excel file in the user's own Dropbox. What each function must do is in services.js.

## Rules and pitfalls

- The app was once called CookToBook. Its file keeps that name, because it is found by it, and so does the folder until the app is renamed at Dropbox.
- The app key is public by design. There is no secret, and none may be added.
- Signing in leaves the page and comes back to it, because phones handle that better than a second window. What is being typed is kept (see app.jsx).
- Dropbox lets us in until the user ends it. So the pass is a lasting key to our own folder: it stays in this browser, and is never put with the recipes.
- "sharing.write" is for sharing a book with friends (see friends.js).
- Every write names the version it replaces. Dropbox refuses it when another device was first.
- Nothing is loaded for Dropbox until it is used.
