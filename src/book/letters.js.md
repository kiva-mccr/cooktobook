# letters.js

Finds the fonts for what the book fonts lack: emoji, and Chinese, Japanese, Korean, Hebrew and Arabic letters.

## Rules and pitfalls

- A book without them must download nothing more, so letter-files.js, which lists over a thousand files, is only loaded when it is needed.
- Typst itself takes the first font that has a letter, so nothing in book.typ names these fonts.
- Emoji come from one whole font. Cut in pieces, a hand and its skin tone can be in different ones, and then the hand is lost.
- `ours` are the signs in IBM Plex Sans, which every book has. A test compares them with the font.
