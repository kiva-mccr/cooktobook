// Notes: links.js.md
import { slug } from '../engine/recipe.js'
import { idOf, titleOf } from './books.js'
import { same } from '../engine/same.js'

/** The same records, with each link pointing at a recipe that exists, under its title of now. */
export function findLinks(records) {
  const byKey = new Map(records.map((r) => [r.key, r]))
  let byTitle
  return records.map((record) => {
    const { ingredients } = record.book
    if (!ingredients.some((row) => row.swap === 'make')) return record
    byTitle ??= new Map([...records].reverse().map((r) => [slug(titleOf(r)), r]))
    const found = ingredients.map((row) => {
      if (row.swap !== 'make') return row
      const { link, ...rest } = row
      const to = byKey.get(link) ?? byTitle.get(slug(row.original))
      return to && to.key !== record.key ? { ...rest, original: titleOf(to), link: to.key } : rest
    })
    return same(found, ingredients) ? record : { ...record, book: { ...record.book, ingredients: found } }
  })
}

const linksOf = (record) => record.book.ingredients.flatMap((row) => row.link ?? [])

/** The recipes in `everything` that `some` link to, also by way of another, and that are not in `some`. */
export function linkedFrom(some, everything) {
  const byKey = new Map(everything.map((r) => [r.key, r]))
  const seen = new Set(some.map((r) => r.key))
  const found = []
  const follow = (record) => {
    for (const next of linksOf(record).map((key) => byKey.get(key))) {
      if (!next || seen.has(next.key)) continue
      seen.add(next.key)
      found.push(next)
      follow(next)
    }
  }
  some.forEach(follow)
  return found
}

/** Those of `others` that one of `some` links to itself, each with the title of the first that does. */
export function linkedStraight(some, others) {
  const from = new Map()
  for (const record of some) for (const key of linksOf(record)) if (!from.has(key)) from.set(key, titleOf(record))
  return others.filter((r) => from.has(r.key)).map((record) => ({ record, from: from.get(record.key) }))
}

/** Links by recipe id, for a book in which these records are together. */
export function linksInside(records) {
  const ids = new Map(records.map((r) => [r.key, idOf(r)]))
  return (row) => (ids.has(row.link) ? { ...row, to: ids.get(row.link) } : row)
}
