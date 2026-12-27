# vite.config.js

Build settings for the site, and what is kept for offline use.

## Rules and pitfalls

- `base` must match the repository name, because GitHub Pages serves the site from /cooktobook/. If it is wrong, the page loads without its styles.
- A new version is fetched in the background and shown the next time the app is opened. It never reloads the page, because someone may be typing.
- PaddleOCR.js does its work in a worker file that holds OpenCV and the rest. Its other file imports them again for use without a worker, which is 8 MB for nothing. Here those imports are left empty.
- What only the book, other alphabets or a photo need is large, so it is kept from its first use on.
- Android may cut an icon to a circle. icon-round.png is the logo a little smaller, so nothing of it is cut off.
