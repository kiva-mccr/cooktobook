# friends.js

Whole books that friends share. Each shared book is a file in the sharer's own online storage, which anyone with its link can read.

## Rules and pitfalls

- The app was once called CookToBook. The file still says so in `app`, or books shared before would no longer open.
- There is no server and no list of people. A friend is only the address of their file, and `shares` says which of my books have such a file.
- The file is made from what is saved, right after a sync, by whichever device synced. It must come out the same on every device, so nothing in it may depend on the time or the device. What is in the storage says whether it is up to date, never a note on this device: another device may have written since.
- A file that no share knows of is a link that nobody can turn off, so it is deleted. Not in its first hour: the device that made it may not have synced yet.
- `shares` is about the storage that is connected. Disconnecting forgets them here, and they come back from the spreadsheet. Moving turns the links off.
- Write to the file by its id, never by its path: then a link that was turned off on another device can never come back to life.
- Stories stay out unless they are ticked, like in a recipe's link.
- A link leads only to the services named here, so that nobody can make the app open another address.
- A friend's file comes from outside, so it is checked. A recipe that cannot be read is left out, and counted.
- What was last seen of a friend's book is kept, so it opens offline. It has a database of its own, because store.js reads everything at every save.
- Dropbox answers a link that was turned off with an error of its own, and lets any page read that. So it can be told from being offline.
