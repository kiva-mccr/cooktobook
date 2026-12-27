# sheet.js

Turns everything the app keeps into the tabs of the Google spreadsheet, and reads them back. No network here.

## Rules and pitfalls

- People edit the spreadsheet by hand. What cannot be read is never taken for deleted and never written over: its rows are kept in `unread` or `damaged` and put back as they are, or reading stops with a Trouble that says in plain words what to correct.
- The columns of the first four tabs follow from the recipe format (`fields` in recipe.js), and are found by their heading. So a new field needs nothing here, as long as recipes without it are still valid. Raise `format` only for a change that an older app would get wrong.
- `readAs` is the measures (and "drink") and text a line's parts and weight were made from. When it differs from the line, someone edited the line by hand, and it is read again. So write it from what was read, never by itself.
- A swap belongs to the line above it. When someone deletes that line and leaves the swap, it goes to the line before.
- Columns that people add are carried along with their row.
- A cell in Excel holds 32,767 characters, fewer than in Google Sheets, and people may move from one to the other. Long settings go on in the next cells.
- "moved" says that the recipes went to another service, and what they were then. See exchange.js.
- Whoever the spreadsheet is shared with can read the friends in it. So never put anything there that lets someone change a shared book.
