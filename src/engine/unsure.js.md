# unsure.js

Finds the words that the photo reader was unsure of, so that they can be marked in the photo and in the text.

## Rules and pitfalls

- On 12 real pages, most words below this limit were wrong, and most wrong words were below it. A mark is a hint: words without one can be wrong too.
- The text was tidied, joined and cut after it was read. So the letters of both are laid beside each other, and a mark goes on what stands in the same place.
- A mark is the number of a word in the line. When the text is changed, use marksAfter(), or the marks end up on other words.
