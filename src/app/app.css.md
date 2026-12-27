# app.css

The look of the app: quiet green, strong borders, slab titles.

## Rules and pitfalls

- Every colour has a light and a dark value, in the list at the top of app.css. look.jsx picks which one shows.
- Buttons and other tap targets are at least 44px high.
- Text fields are 17px, because iPhones zoom in on anything under 16px.
- Buttons and fields have a 1.5px border in the text colour (--edge); soft lines use --line.
- A font named here must be loaded in main.jsx. test/look.test.js checks that, and that text is dark enough.
- `story`, `tip` and `warning` are the kinds of a note. Give nothing else these class names.
