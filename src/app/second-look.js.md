# second-look.js

Finds a small fraction, such as ⅔, at the start of a line in a photo.

The text reader misreads those. So the upper and the lower digit are cut out here, to be read again as "2/3" in letters of the usual size.

## Rules and pitfalls

- `gray` has one byte for each pixel, 0 for black, of a line that is about 96 pixels tall. Nothing here needs a browser.
- Ink that runs together hides a digit, and thin ink breaks. That is why several limits between ink and paper are tried.
- No library: this is one narrow job, and the reader's own library does not offer its image tools.
