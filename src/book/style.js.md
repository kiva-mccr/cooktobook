# style.js

The styles a book can be printed in: the two that come with the app, and those people make themselves.

## Rules and pitfalls

- A style is a name ("editorial"), or an object for one that somebody made. Such an object is saved on devices, in backups and in binders. So never rename a value; a new part must be optional.
- `settingsOf` turns either into the settings book.typ reads. Lettering is one file in src/book/styles, with sizes in points; the other choices change a few of its settings.
- A font of someone's own is named by the hashes of its files (own-fonts.js). `family` is what Typst calls it, `name` is what people see.
- Typst goes by the family name, so an added font takes the place of files of ours with the same one. IBM Plex Sans, which is in every style, cannot be added.
- The color must be dark enough to read on paper: pass it through `readable`.
