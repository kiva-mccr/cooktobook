# squeeze.js

Gives letters their normal width again where a page bends into the fold and they stand closer together. flatten.js only corrects up and down.

## Rules and pitfalls

- How it works: the reader says where on the line each letter is. How far they are apart, compared with how wide those letters usually are, is the width of the print at that spot. What the lines agree on is the bend of the page.
- Each line has its own size of print, so a line only counts for how it changes along the way. A page with only short lines says nothing.
- Only widening, and never more than `most`: there is no more detail to win.
