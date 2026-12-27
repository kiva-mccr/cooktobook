# font-files.js

Brings the font files of people's own styles to the online storage, and from there to their other devices. The styles themselves are in the spreadsheet.

## Rules and pitfalls

- The folder is looked at each time, and nothing is remembered about it. So a file that got lost there comes back from any device that has it.
- A file is named by the hash of its bytes (see own-fonts.js), and is only kept when that fits.
- Another device may add a file just before its style can be seen, so only files that no style uses for an hour are deleted.
