# typesetter.js

Downloads Typst (the typesetting tool) and says how far it is.

## Rules and pitfalls

- The site sends the file compressed, about 11 MB, but the browser counts it unpacked. So progress is a share of the whole, never megabytes.
- __TYPST_BYTES__ is filled in by vite.config.js.
