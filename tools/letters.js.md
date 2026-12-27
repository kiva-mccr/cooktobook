# letters.js

Writes down which letters are in each piece of the Noto Sans fonts, for src/book/letter-files.js. Run `npm run letters` after updating those fonts.

## Rules and pitfalls

- The lists that come with the fonts (unicode.json) name thousands of letters that are not in the files, and each would print as an empty box. So the files themselves are read here.
