// Purpose: recipes in their chapters, as on the contents page of the book.
import { titleOf } from './books.js'

export const { compare: byName } = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })
const chapterOf = (r) => r.book.recipes[0].category.trim()

/** Both by name, and what has no chapter comes last. `row` shows one recipe, with its key. */
export function Chapters({ recipes, row }) {
  const sorted = [...recipes].sort((a, b) => byName(titleOf(a), titleOf(b)))
  const names = [...new Set(sorted.map(chapterOf))].sort((a, b) => !a - !b || byName(a, b))
  return names.map((name) => (
    <section class="chapter" key={name}>
      <h2>{name || 'Other recipes'}</h2>
      <ul>{sorted.filter((r) => chapterOf(r) === name).map(row)}</ul>
    </section>
  ))
}
