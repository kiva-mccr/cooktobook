# own-fonts.js

Keeps font files that people add for their own styles, on the device.

## Rules and pitfalls

- A file is kept under the hash of its bytes, so the same file is never kept twice and a style always gets the exact font it was made with.
- They have a database of their own. store.js reads all its settings at every save, and fonts are large.
- Files stay until `keepFonts` is told which are still used.
