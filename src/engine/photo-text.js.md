# photo-text.js

Turns what the text reader found in a photo into lines that sort-text.js can sort, and decides which amounts a person must look at.

## Rules and pitfalls

- The reader knows ½ ¼ ¾, but no thirds or eighths: it reads ⅓ as ½, or as 3. So every fraction gets a second look (see app/second-look.js), and settle() compares the two. A wrong amount is worse than a question: in doubt, ask.
- Lines are { text, box, tall }, where `box` is [left, top, right, bottom] in the photo. The order they come in is not the reading order.
- Only the start of a line gets the second look. A fraction further on is asked about, also in a step.
- `cut` on a line says that it runs off the photo to the left or right.
- `of` on a line says which lines of the photo it was made from, so that the photo can be shown beside it.
