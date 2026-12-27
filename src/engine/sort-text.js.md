# sort-text.js

Turns a pasted or opened text, with one recipe or hundreds, into recipes whose every line has a kind: title, ingredient, step and so on.

Plain rules, no model. No library was found for this. People correct the kinds afterwards, so a wrong guess costs a tap, and no line may ever vanish.

## Rules and pitfalls

- A line is { text, level, list }: `level` is the heading level (0 for none) and `list` is "ol" or "ul", both from Word. Plain text has neither.
- Heading styles are trusted over looks. Without them, a title is a short line that is followed by amounts.
- A recipe is { chapter, on, lines }. Its title and the chapter that starts above it are lines like the others, so changing a kind can split a recipe or join it to the one above. That, and which chapter it is in, is regroup().
- `on` is only set when a person ticks or unticks it. See isOn().
- `of` on a line (from a photo, see photo-text.js) is passed along untouched.
- Lines are only ever joined or marked "skip", never dropped.
- Text copied from a website brings its buttons and stars along, such as "Print" and "1x 2x 3x". These become "skip" (`around`). Only add a line there that can never be part of a recipe: when many recipes are added at once, nobody sees what is left out.
- withoutNumbers() is for what is typed or pasted straight into the boxes of a new recipe. It leaves numbers alone unless they count up from 1, because "2) Bake" by itself may mean something.
