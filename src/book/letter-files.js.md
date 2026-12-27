# letter-files.js

Knows which piece of the Noto Sans fonts holds a letter. Only letters.js uses it.

## Rules and pitfalls

- @fontsource cuts a font into about a hundred pieces. Stay on version 5: version 6 has no pieces, so one Chinese letter would cost megabytes.
- letters.json says which letters are in each piece. tools/letters.js makes it.
- Chinese and Japanese share letters that are drawn differently. Kana anywhere in the book means Japanese, and only what that font lacks is taken from the Chinese ones. So a book with both languages can mix the two shapes.
