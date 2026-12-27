# select.jsx

The bar under the list while recipes are being selected: taking them out of the open book, or deleting them.

## Rules and pitfalls

- These two are kept apart in words and looks. Taking out leaves the recipe in its other books and under "All recipes". Deleting removes it from all of them, so it asks first and names the other books.
- The delete button can land where the finger just was, so it ignores a quick second tap.
- A search can hide selected recipes. They still count, so the bar says so.
