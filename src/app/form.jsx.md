# form.jsx

Typing a recipe in, and editing one as text.

## Rules and pitfalls

- The form remembers which version of the recipe its text came from, because another tab may save the recipe while this form is open.
- `checked` is the text whose weights need no new check. While the ingredients are the same as in it, the form saves by itself, with `onSave`.
- `bring` draws the box for pasting and opening a file. It is told whether the form is empty, because what is brought in must not replace what is typed.
- `notes` came with a pasted recipe. They are not typed here, only shown.
