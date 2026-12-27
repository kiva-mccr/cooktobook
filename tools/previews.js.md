# previews.js

Makes the sample pages shown beside the book settings, with the real book. Run `npm run previews` after changing the book's design.

## Rules and pitfalls

- One file for each style, paper and binding, with eight pages under each other: page n has the story note if n & 1, the tip if n & 2, the warning if n & 4. src/app/book.jsx counts the same way.
- src/app/first-page.webp is the page on the first screen.
- The picture in the readme is the last of those pages in both styles.
