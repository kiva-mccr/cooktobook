# links.js

Finds the recipes that recipes link to, such as how to make the buttermilk that one of them needs.

## Rules and pitfalls

- A link goes by the key of the other recipe's record, so it survives a new title. Without a key, or when that recipe is gone, it goes by the title: it may have been typed before that recipe was there, or come from a friend.
- A title is never lost. When nothing is found, it stays as plain text.
- What is found here is not saved by itself, only with the next change to the recipe. So nothing looks edited, here or in online storage.
