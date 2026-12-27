# metric.js

Finds temperatures and sizes in a recipe's words, writes "350" and "350 degrees" as "350°F", and works out °C and centimeters for who wants them.

Our own, because the closest library (@jlucaspains/sharp-recipe-parser) reads "350°F" but not "350" or "350 degrees", and no pan sizes.

## Rules and pitfalls

- This is only for showing and printing. The saved words never change.
- Never guess: what can mean two things stays as typed. "3- 9 inch pans" can be three pans, and "10 1/4-inch slices" ten slices.
- A range or a pair is only converted whole. When a part of it is unclear ("8- or 9-inch", "two to three inches"), all of it stays as typed.
- A space can be written many times. Never put `\s*` beside another one in a pattern here: a long run of spaces would then freeze the page. Use `gap`.
- "170°" has no letter, so it goes by the rest of the recipe (scaleOf).
- Only ovens are rounded, to `oven` degrees, so that the time to cook stays right. Bread centers, meat, milk, syrup and oil get the exact whole degree.
- What was worked out is between two signs that no keyboard has, `from` and `to`. Screens and book.typ make it bold, and must never show the signs.
- A change to what "as written" prints makes binder sheets count as changed.
