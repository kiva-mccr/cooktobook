# reader-worker.js

Makes the worker file of PaddleOCR.js also say how sure it is of each letter. The library works that out, but only gives an average for the line.

## Rules and pitfalls

- This changes a copy of the library's file while the site is built, by exact text. After an update of the library it may not fit. Then the build stops here.
- `sure` is from 0 to 1, `steps` is where the letter is, as a share of the width that was read.
