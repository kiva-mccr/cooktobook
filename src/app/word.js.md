# word.js

Reads an opened file into the lines that sort-text.js sorts.

## Rules and pitfalls

- The mammoth library reads Word files. It is loaded only when one is opened.
- Go by what the file is, not by its name: phones drop or change file names.
- Pictures are left behind. For tables, see layOut().
- The HTML that mammoth makes is only read here, never put in the page.
