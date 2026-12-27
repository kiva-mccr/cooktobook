# line-edit.js

What is being changed in one place of a recipe, and putting it in.

## Rules and pitfalls

- What is being changed is kept in localStorage while someone types, so it is plain JSON. `said` means that the words or how they are read were changed, `touched` that anything was. `list` is "ingredients", "steps", "whole" (notes on the whole recipe, `id` is where they stand), "info" (title and facts) or "heading".
- Only what was touched is put in. The rest may have changed in another tab or on another device since it was opened, and must stay.
- When the line is gone by then, all of it becomes a new line, so nothing typed is lost.
