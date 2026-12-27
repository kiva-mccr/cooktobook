# share.js

Puts one recipe inside a link, and takes it out again. Nothing is stored online: the part after # is never sent to the site. A shared book (friends.js) holds its recipes in the same form.

## Rules and pitfalls

- The parts and weights travel along, not only the text, so that a friend sees the same weights and salts whatever their own table or picks say.
- Ids stay behind: they are long, and the friend's app makes its own.
- Links live on in people's messages. Raise `version` when an older app would misread one, and keep reading the older ones. A recipe without swaps still says 2, because older apps can read it.
- A linked recipe does not travel along, only its title.
- A message may put a full stop or bracket right behind a link. It is ignored.
- A link comes from outside, so it is checked, and unpacking stops at `most`: a short link can unpack to something huge.
