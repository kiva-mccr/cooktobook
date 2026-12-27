# vite.config.js

Build settings for the site, and what is kept for offline use.

## Rules and pitfalls

- `base` is relative, so the same build works at any address. Anything that needs a whole address must make it from `location` (see `home` in away.js).
- A new version is fetched in the background and shown the next time the app is opened. It never reloads the page, because someone may be typing.
- That page is still the old version, and the update removes its files. public/last-version.js keeps a copy of the scripts, or it could no longer open Word files, read photos or sync.
- PaddleOCR.js does its work in a worker file that holds OpenCV and the rest. Its other file imports them again for use without a worker, which is 8 MB for nothing. Here those imports are left empty.
- Cloudflare takes no file over 25 MB. test/page.test.js looks at every file.
- What only the book, other alphabets or a photo need is large, so it is kept from its first use on.
- Android may cut an icon to a circle. icon-round.png is the logo a little smaller, so nothing of it is cut off.
