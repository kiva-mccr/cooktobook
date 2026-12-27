# sync.jsx

Online storage on the screen: when to sync, the page where a service is chosen, the button in the top bar and what is said about it.

## Rules and pitfalls

- The page also saves and restores backups, so it is there even when the site has no service.
- A sign-in window may only open on a tap, so nothing here opens it by itself. While signed in, changes go along shortly after they are saved.
- Signing in to Dropbox or OneDrive leaves the page. What was going to be done comes back with it, as `then`.
- What lets us in is kept in the browser only, and never with the recipes.
- One sync at a time, also with a second tab open.
- Before anything is connected, the same place in the top bar holds a link to the page where a service is chosen (in app.jsx), so it is found in a long list.
- The books that friends see are brought up to date after each sync.
- So are the font files of people's own styles.
- When another device moved the recipes, nothing syncs until the user chooses.
