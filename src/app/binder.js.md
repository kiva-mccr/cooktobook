# binder.js

Knows which sheets are in the printed binder, and which of them are new, changed or gone since. No screen and no typesetting here.

## Rules and pitfalls

- `print` is everything on a recipe's sheet, as text. A sheet is out of date when that text differs, so an edit that prints the same asks for nothing. Ids are left out, because they can change while the sheet does not.
- The contents sheets are worked out from the titles and chapters of the sheets in the binder, also when a recipe has changed since.
- `sections` are the chapter pages of either kind, and `contents` the sheets at the front. With "Name and recipes" the contents are one list of all chapters, printed again whenever a chapter page changes. `front` says whether the binder has that list. If not, it is offered.
- Chapters keep the order that they have in the binder, so `sheets` is sorted by it.
- `look` holds the whole of a style someone made, not only its id: the binder stays in the style it was printed in, also when that is changed or deleted.
- Making a PDF only sets `made`. It becomes `now` when the user says that the sheets are in the binder, because a site cannot see the printer.
