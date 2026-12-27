# Roadmap

Each step should leave something usable on its own.

## Build order

- [x] Repository and first page
- [x] **Engine:** recipe format, ingredient parser, density table and conversion rules, with tests. No screens.
- [x] **Measure the parser** on 300 real ingredient lines. First blind run: amount and unit right on 98.7%, ingredient name on 93.3%.
- [x] **PDF book:** one template, the standard layout, two type styles, letter and A4, bound or binder.
- [x] **App, recipes:** add, edit and browse recipes, check ingredients, add notes. Stored on the device, with a backup file. Works offline.
- [x] **App, book:** choose the settings, see a sample page and make the PDF.
- [x] **Scaled printing:** half, double or any size from the recipe screen, as a one-recipe PDF.
- [x] **Amounts in the steps:** they scale with the batch when the food is in the ingredient list. Any other amount stays as written and is named.
- [x] **Baking a bigger or smaller batch:** under the baking step, what happens to the oven, the pans and the time. It names only the recipe's own numbers, and never works out a new baking time.
- [x] **Printing only what changed** in a binder.
- [x] **Chapter pages:** a page before each chapter, with its name or also its recipes. The contents stay at the front.
- [x] **Several books** from one set of recipes, such as cocktails beside family recipes.
- [x] **Removing several recipes** from the list, out of one book or out of all.
- [x] **Simpler screens:** the recipe before its settings, a book's actions under its name, the usual print choices first, and a weight check that asks its questions first.
- [x] **Brands and drinks:** a brand on any ingredient, drinks in ounces or millilitres, and everyone picks the units they see and print.
- [x] **More units:** other spellings, dessertspoon, gill, and names such as square and knob when typing. Weights in grams or ounces.
- [x] **°C and centimeters:** oven temperatures and pan sizes as written, in °C and cm, or both. “Bake at 350” always shows and prints as 350°F.
- [x] **Your own book style:** lettering or your own font, size, layout, one color and units, by hand or with the help of any AI, by copy and paste.
- [x] **Swaps and linked recipes:** what can be used instead of an ingredient, with its own weights, and a link to the recipe that makes it. Added to its line or typed as an “or” line.
- [x] **Suggested swaps:** a short list with named sources, offered while adding a swap.
- [x] **One way to edit:** the Edit button, then a tap on any line for its words, weight, swaps and notes. Everything as text is still there too.
- [x] **Your own pages before printing:** the title, contents, a chapter page, a recipe and the index beside the print choices, and the PDF is made in the background.
- [x] **More weights:** the commonest gaps in the table, such as fish sauce, arborio rice and chives. Chopped dill, mint, sun-dried tomatoes and plain "bread crumbs" stay without a weight, because no source has a reliable figure.
- [x] **Emoji and other alphabets in the book:** Chinese, Japanese, Korean, Hebrew and Arabic, with only the letters a book needs fetched. Hebrew and Arabic recipes run from the right.
- [x] **Light or dark:** the app follows the device, and the sun or moon at the end of the list flips it.
- [ ] **Sync through your own online storage,** optional, for your own devices. Google Drive, Dropbox and OneDrive, and moving between them, are built and tested against stand-ins. Your own styles, their fonts and the style of each book go along. Dropbox is on, and worked with a real account. Google Drive and OneDrive stay hidden until the site has their ids.
- [x] **Importers, text:** paste recipes or open a Word file, one or many at once.
- [x] **Importers, photos** of printed pages and screenshots, read on the device.
- [x] **Photo as taken:** while checking text read from a photo, hold or tap a button to see the photo without corrections.
- [x] **Highlight the words:** slide across words, or tap the first and the last, then pick what they are. Words of one type join by themselves.
- [x] **Sharing a recipe by link.** The recipe is inside the link, so there is no server.
- [x] **Friends:** a link to a whole book that keeps up with it, and a page with your friends' books. There is no server: the copy is in the sharer's own Dropbox, and friends need no account. A link can also be pasted, because an iPhone opens links in Safari and not in the app on the home screen.
- [x] **First screen with a finished page:** a picture of a printed recipe, and an example to look around in.
- [x] **A view for cooking:** large text, lines to cross off, and a screen that stays on.
- [x] **Lines to write on** under a printed recipe, where its page has room.
- [ ] **Shared fixes:** ask once, then share ingredient matches anonymously. They only show which names to look up; weights still come from King Arthur or USDA. Build it just before opening to the public.
- [ ] **Open it to the public.**

Later, maybe: nutrition, baker's percentages.

## Ideas, not approved yet

- Google Drive and OneDrive carry your own styles, but not their fonts yet. Dropbox carries both.

## Not yet verified

- How well the parser reads home cooks' own shorthand. It was measured on newspaper recipes.
- The app and its PDFs on real phones, above all an iPhone. They work in Chromium, Firefox and WebKit (Safari's engine) on a computer, also at phone size.
- Google sign-in from a static page, and Google's review before going public.
- Reading photos on real phones: it needs about 0.9 GB of memory for a moment, which an iPhone may refuse.
- Whether messaging apps keep a recipe's link whole. Of 123 home recipes half are under 1,200 characters, and the longest is 2,800.
- Copying a friend's link in Safari on an iPhone and pasting it in the app on the home screen.
- Sharing a book from a real Dropbox account. A made-up one was used in the tests.
- Sharing a book from Google Drive or OneDrive: whether a friend can read it without signing in. Until then, only Dropbox offers it.

## Still open

- Finer styling of the book.
- Which figure to use for baking soda, yeast and dried cranberries, where the two sources differ most.
- Google Drive: opening a spreadsheet that someone shared inside the app. With one spreadsheet for all books, sharing it shares every book.

## Known problems

- Deleting an ingredient by hand in the spreadsheet, but not its swaps, gives them to the line above.
- Thai, Hindi and other alphabets print as empty boxes. Emoji, Chinese, Japanese, Korean, Hebrew and Arabic do print.
- Amounts are only read in English. So recipes in other languages get no weights, and the ingredient index lists their lines whole.
- A book with both Chinese and Japanese recipes can show some shared letters in the other language's shape.
- About 1 in 5 guessed brands is a place or a variety. One tap corrects it.
