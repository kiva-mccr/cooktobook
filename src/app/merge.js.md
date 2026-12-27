# merge.js

Works out what changed on this device and what changed in the spreadsheet since they last agreed, and puts the two together.

## Rules and pitfalls

- Changes are found by comparing with `seen`, how everything was at the last sync, and never by date: nobody dates an edit made in the spreadsheet.
- Nothing is lost. Changed on both sides keeps both versions, and changed on one side wins over deleted on the other. At a first meeting there is nothing to compare with, so what differs counts as changed on both sides.
- A recipe or binder that cannot be read in the spreadsheet is left alone on both sides until someone mends it.
- The text of a recipe and the books it is in are compared apart, so ticking a book here and editing the text there are not a clash.
- A recipe's id is only a name, so it is not part of its text. The one in the spreadsheet wins, or two devices would keep renaming it.
- `seen` may be from before there were friends, so read it through whole().
- Of a style changed on both sides, the one saved last wins. Its name must be unlike the others, in the order of the spreadsheet, because names are all that tells styles apart on the screen.
- Which style a book wears (`wears`) has no date. When both sides chose, the device that syncs last wins, except at a first meeting: there the spreadsheet does.
- Text leaves out empty fields and "food", which is what no kind means, so a new field does not make every recipe look changed, and rounds numbers, because a spreadsheet may drop the last digit.
