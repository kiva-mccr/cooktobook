# brands.js

Finds the brand in an ingredient line, such as "King Arthur" in "2 cups King Arthur flour".

A list of brands would never be complete, and no library has one. So a brand is a name with a capital letter that is not on the lists in the file. The user corrects a wrong guess once, and the app remembers.

## Rules and pitfalls

- Most capitals are NOT brands: places, varieties, cheeses and wines come ten times as often. When in doubt, no brand. The line then prints the same.
- What is left without the brand must still name a food. So "Campari" and "Tabasco sauce" are ingredients, not brands of one.
- Tried on 43,000 lines from the New York Times that the lists were not made from: about 4 in 5 guesses were brands. The misses are now on the lists.
