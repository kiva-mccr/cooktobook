# google.js

Keeps the recipes in a Google spreadsheet in the user's own Drive. What each function must do is in services.js.

## Rules and pitfalls

- Nothing is loaded from Google until the user opens the page to connect.
- The client id is public by design. There is no secret, and none may be added.
- Google signs a page in for about an hour, and only on a tap. So signIn() must run straight from a click, with the script already loaded.
- The only permission is drive.file: the files this app made.
- Columns that people added are only written when their rows moved, because a formula or date in them then becomes plain text.
