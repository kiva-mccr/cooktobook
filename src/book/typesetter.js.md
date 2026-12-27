# typesetter.js

Downloads Typst (the typesetting tool) and says how far it is.

## Rules and pitfalls

- Typst is packed when the site is built (see vite.config.js) and unpacked here, because Cloudflare takes no file over 25 MB.
- __TYPST_BYTES__, its packed size, is filled in by vite.config.js.
