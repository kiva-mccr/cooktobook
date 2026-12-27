# reader-files.js

Gets the photo reader onto this device and says how far that is.

## Rules and pitfalls

- The files are only fetched here, not used. The offline part (the service worker) keeps them, and the reader then finds them there. Without it they would be downloaded twice, so then this does nothing.
- Files arrive compressed but are counted unpacked, so each file counts for its compressed size: __READER_FILES__, filled in by vite.config.js.
