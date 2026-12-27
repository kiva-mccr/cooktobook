# words.jsx

The words of one ingredient line, to highlight and give a type.

## Rules and pitfalls

- Highlighting is our own, not the browser's text selection, because phones put their copy menu over that. Up and down still scrolls the page, so a finger that leaves the row may be taken for scrolling: tapping the first and the last word always works, and so does the keyboard.
- Words of one mark are drawn as one block. setPart() joins neighbours of one type, so there is no button to split or to combine.
- Hebrew and Arabic words that stand together run from the right.
- While sliding, the row holds the pointer, so the click at the end is not a tap.
