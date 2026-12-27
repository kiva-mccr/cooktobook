# check.js

What the checker screen does to a line: change what a part is, weigh it again, suggest a match. Also remembers matches the user picked by hand.

## Rules and pitfalls

- A pick is remembered for the ingredient plus every word that changes what a cup of it weighs: "chopped walnuts", "walnuts" and "rice, cooked" are three different things. So are "rice" and "rice, cold", which was cooked.
- Correcting a part must not hide a doubt it did not settle: "1 heaping cup" stays doubtful whatever is corrected.
- Salt is the exception: the same word can mean another grain size in the next recipe. So a pick for salt counts in its own recipe only. It is never saved with the picks, but read back from the recipe's lines by withSalts().
- A brand is part of what a pick is remembered under, so "King Arthur flour" is asked about once and "flour" never. `brands` holds which words the user said are a brand (true) or are not (false).
- The user's own weights are only ever used through a pick, so their names are marked and never equal one in the table. They count as liquids, so "8 oz" of them is asked about and never taken for a weight.
