# flatten.js

Makes the lines of a curved page straight again, before it is read. A page of an open book bends towards the middle. The reader works with boxes, and a bent line fills its box so badly that it is skipped or misread.

## Rules and pitfalls

- How it works: a line of text has its ink in the same rows as the piece of text beside it. The shift between the two is the slope there. Slopes from all over the page are made into one smooth surface, which wrong ones (pictures, wood grain) hardly move.
- Only up and down is corrected, not the narrowing towards the fold.
- A ready-made model for this (UVDoc) would add about 30 MB to the download.
