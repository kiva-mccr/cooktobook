# lines.jsx

Editing a recipe. It looks like the recipe, and a tap on a line opens everything about that line: its words, weight, swaps and notes.

## Rules and pitfalls

- One line is open at a time. Going on to another, or away, saves it, and app.jsx does so when the page is left by Back. Only Cancel drops what was typed.
- What is typed goes to `onType` at once, so that it survives a reload.
- What a change does to the recipe is in line-edit.js.
- The amounts are as written here, never those of a batch.
