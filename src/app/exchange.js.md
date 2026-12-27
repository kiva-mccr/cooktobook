# exchange.js

One sync between this device and the spreadsheet in an online storage service, and moving from one service to another.

## Rules and pitfalls

- Write the spreadsheet first, then the device. The other way round, a failed write would make a second copy of a clash at the next try.
- Google Sheets has no lock, so a device that read just before us can write over what we wrote. Each device therefore numbers its writes, and "devices" in the spreadsheet says which write of each device is in there. `log` remembers what was agreed at which numbers, and we compare with the last entry that is wholly in the spreadsheet. It is noted before writing, in case the answer never comes.
- The numbers stay with the recipes when they move or a file is made anew, so this also works between files. There, only what was agreed at first counts (`first`): edits by hand have no number, and may not be in the other file.
- `drive.devices` are the numbers that this device holds itself. What we write has them too. Never claim more, or the other device drops its edit.
- Where the service can tell that the file has changed, write() throws Overtaken and we start again.
- The old file gets a note, "moved". Other devices stop there. It also says what was in the file then, so that edits by hand are found when moving back.
- Columns that people added go along only to a new file or on the way back.
