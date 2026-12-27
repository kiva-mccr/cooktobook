# book.typ

The look of the book. The only template: every style, paper size and binding goes through it. It prints what pages.js wrote to book.json.

## Rules and pitfalls

- What differs between styles is a setting in src/book/styles, never a copy of this file.
- Recipe text and notes always print in black; only titles, headings, lines and step numbers take the style's color. Note kinds differ by shape and label.
- Text from recipes arrives as strings, so "#" or "*" in a recipe is harmless. Never pass it to eval().
- The book fonts have no thirds or eighths, so all fractions are built here.
- A block with `breakable: false` that is taller than a page loses its end. Use `keep-together` for anything a cook can type at length.
- A PDF may hold only some sheets. Link to a recipe through `linked`, because Typst stops at a link to a page that is not there.
- A recipe in Hebrew or Arabic (`rtl`) runs from the right. Use `start`, never `left`, for what must turn around with it. Everything a cook typed goes through `run`, or its parts can be printed in a wrong order.
