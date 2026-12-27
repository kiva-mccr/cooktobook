# look.jsx

Light or dark. The app looks like the device until someone flips it.

## Rules and pitfalls

- The choice is `data-look` on the page, and app.css turns that into `color-scheme`. Never set `color-scheme` from here: for older browsers the build rewrites the colours, and only sees what is in the stylesheet.
- The page is what counts, not what was kept: a browser may keep nothing.
- index.html sets a kept look before anything is drawn, or the page flashes. It reads the same name, "look".
- Flipping back to what the device shows forgets the choice, so the app follows the device again.
- Kept on this device only. It is not synced, nor in a backup.
