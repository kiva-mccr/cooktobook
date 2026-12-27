# pdf.js

Makes the PDF, the sample page and pages to look at before printing, in the browser, with Typst (the typesetting tool).

## Rules and pitfalls

- The app uses background.js, which runs this in a worker, so there is no page (`document`) here. It fetches Typst, about 28 MB (11 MB compressed), on first use.
- Files are downloaded here and not by Typst, which remembers a failed download until the page is reloaded.
- Only the chosen style's fonts are loaded. IBM Plex Sans comes along in every style, for signs the book fonts lack, such as the ″ in "9″ pan".
- Emoji and other alphabets add fonts only when the book has them (letters.js).
- Typst reads .ttf files, not .woff or .woff2. Fonts in src/book/fonts are unchanged copies from Google Fonts, under the licences beside them.
- Styles are in style.js, and fonts that people add in own-fonts.js.
- Everything asked of Typst waits in one line: a page being made reads /book.json, which the next one replaces.
- The script Typst puts in its pictures is left out: it is not valid inside an image, which then stays blank.
- The sample page is a picture (SVG) of the same pages the PDF would have.
- To look at a few pages, only the first recipe is typeset. The lists of a bound book need the page numbers of all recipes, so for those the whole book is. Typst remembers that work, so the PDF after it is quick.
