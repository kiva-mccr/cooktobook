# paste.jsx

A friend's link that was opened in the wrong place. On an iPhone, links open in the browser, which shares nothing with the app on the home screen. So the browser offers to copy the link, and the app has a field to paste it in.

## Rules and pitfalls

- A pasted link goes to its own address in the app, as if it was tapped. The pages there check it, because it comes from outside.
- Only the part from # on counts: the site may move, and old links live on.
- "#friends/…" is what the address bar shows once a book was opened. It is taken as "#friend/…", the link that was sent, because only that adds the book.
- A field of one line drops line breaks, which would glue the next line of a message to the link. So the link is taken out while pasting.
- A page can't tell whether the app is on the home screen, so the tip asks.
