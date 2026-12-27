// Purpose: scores the line reader against 300 real ingredient lines labelled by
// hand. Run `npm run score` to see the numbers and every miss.
//
// Rules and pitfalls:
// - test/data/real-lines.json is a random sample of the New York Times
//   ingredient-phrase-tagger data (Apache 2.0). The labels are ours.
// - Never change a label to raise the score. Fix a label only if it is wrong.
// - `risky` counts lines a person called unclear that the reader did not doubt,
//   and that have a unit. Those could get a wrong weight, so they matter most.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { parseLine } from '../src/engine/parse-line.js'

const lines = JSON.parse(readFileSync(new URL('./data/real-lines.json', import.meta.url), 'utf8'))
const near = (a, b) => (a === null || b === null ? a === b : Math.abs(a - b) < 0.002)

// The labels are from before there were brands, so a brand in front of the
// ingredient counts as part of its name.
const name = ({ original, marks, ingredient, brand }) => {
  const [first] = marks.filter((m) => m.part === 'ingredient')
  const own = marks.find((m) => m.part === 'brand')
  return brand && own.start < first.start ? `${original.slice(own.start, first.start)}${ingredient}` : ingredient
}

export function score() {
  const misses = { amount: [], ingredient: [], risky: [], overcautious: [] }
  const results = []
  for (const want of lines) {
    const got = parseLine(want.line)
    results.push(got)
    if (!near(got.quantity, want.quantity) || !near(got.quantityMax, want.quantityMax) || got.unit !== want.unit)
      misses.amount.push([want, got])
    if (name(got).toLowerCase() !== want.ingredient.toLowerCase()) misses.ingredient.push([want, got])
    if (want.unclear && want.unit && !got.doubts.length) misses.risky.push([want, got])
    if (!want.unclear && got.doubts.length) misses.overcautious.push([want, got])
  }
  return { total: lines.length, misses, results }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { total, misses } = score()
  for (const [kind, list] of Object.entries(misses)) {
    console.log(`\n${kind}: ${list.length} of ${total}`)
    for (const [want, got] of list)
      console.log(`  ${want.line}\n    read as: ${got.quantity} | ${got.unit} | ${got.ingredient} | ${got.doubts}`)
  }
}
