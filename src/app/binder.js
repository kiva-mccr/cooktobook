// Notes: binder.js.md
import * as v from 'valibot'
import { bookPages, byName, measuring, sectionKinds, Units } from '../book/pages.js'
import { Style } from '../book/style.js'
import { isDrink, isWhole } from '../engine/recipe.js'
import { measureNames } from '../engine/weigh.js'
import { idOf } from './books.js'
import { wholeBook } from './store.js'
import { same } from '../engine/same.js'

const Pages = v.strictObject({
  look: v.strictObject({
    style: Style,
    paper: v.picklist(['us-letter', 'a4']),
    notes: v.array(v.picklist(['story', 'tip', 'warning'])),
    sections: v.optional(v.picklist(sectionKinds), 'none'),
    units: v.optional(Units),
    lines: v.optional(v.boolean()),
  }),
  // One for each recipe, by the key of its record.
  sheets: v.record(
    v.string(),
    v.strictObject({
      title: v.string(),
      chapter: v.string(),
      measures: v.picklist(measureNames),
      kind: v.optional(v.picklist(['food', 'drink'])),
      print: v.string(),
    }),
  ),
  contents: v.boolean(), // false: printed before there was a contents sheet for each chapter
  indexes: v.boolean(), // whether they are up to date
  // Whether there is one list of contents at the front, beside chapter pages with recipes. Binders from before have none.
  front: v.optional(v.boolean()),
})
export const Binder = v.strictObject({ now: v.nullable(Pages), made: v.nullable(Pages), changed: v.pipe(v.string(), v.isoTimestamp()) })

const lookOf = ({ style, paper, notes, sections = 'none', units, lines }) => ({
  style,
  paper,
  notes,
  sections,
  ...(units && { units }),
  ...(lines && { lines }),
})

function sheetsOf(records, look) {
  if (!records.length) return {}
  const recordOf = new Map(records.map((record) => [idOf(record), record]))
  const { chapters } = bookPages(wholeBook(records), { ...look, binding: 'binder' })
  return Object.fromEntries(
    chapters.flatMap(({ name, recipes }) =>
      recipes.map(({ id, print, notes, ingredients, steps, ...rest }) => {
        const place = new Map([...ingredients, ...steps].map((row, i) => [row.id, i]))
        const plain = (rows) =>
          rows.map(({ id, ...row }) => (row.swaps ? { ...row, swaps: row.swaps.map(({ to, ...swap }) => swap) } : row))
        const sheet = {
          chapter: name,
          ...rest,
          ingredients: plain(ingredients),
          steps: plain(steps),
          notes: notes.map((n) => ({ ...n, on: isWhole(n) ? n.on : place.get(n.on) })),
        }
        const { key, book } = recordOf.get(id)
        return [
          key,
          {
            title: rest.title,
            chapter: name,
            measures: book.recipes[0].measures,
            ...(isDrink(book.recipes[0]) && { kind: 'drink' }),
            print: JSON.stringify(sheet),
          },
        ]
      }),
    ),
  )
}

const oneList = (look) => look.sections === 'list'
/** The binder when all of these recipes are printed as a whole book. */
export const wholeBinder = (records, look) => ({
  look: lookOf(look),
  sheets: sheetsOf(records, look),
  contents: true,
  indexes: true,
  ...(oneList(look) && { front: true }),
})

function contentsOf(sheets) {
  const chapters = new Map()
  for (const { title, chapter } of Object.values(sheets)) chapters.set(chapter, [...(chapters.get(chapter) ?? []), title])
  return new Map([...chapters].map(([name, titles]) => [name, titles.sort(byName)]))
}
/** The sheets with the chapters as they are in the binder, then new ones, and those without a chapter last. */
function inPlace(sheets, had) {
  const names = [...new Set([...had, ...Object.values(sheets).map((s) => s.chapter)])]
  const place = (name) => (['', 'Other recipes'].includes(name) ? names.length : names.indexOf(name))
  return Object.fromEntries(Object.entries(sheets).sort(([, a], [, b]) => place(a.chapter) - place(b.chapter)))
}
const measuresOf = (sheets) =>
  Object.values(sheets)
    .map(({ title, measures, kind }) => ({ title, measures, ...(kind && { kind }) }))
    .sort((a, b) => byName(a.title, b.title))

/**
 * What to print and take out so that the binder `now` holds these recipes. `off`
 * are the keys of recipes to leave for later, and `indexes` whether to print
 * those too. `next` is the binder afterwards, and `only` goes to makePdf().
 */
export function binderChanges(now, records, { off = [], indexes = false } = {}) {
  const current = sheetsOf(records, now.look)
  let after = { ...now.sheets }
  const print = []
  for (const [key, sheet] of Object.entries(current)) {
    const was = now.sheets[key]
    if (was?.print === sheet.print) {
      after[key] = sheet // the cup size may differ, which only "How to measure" shows
      continue
    }
    const on = !off.includes(key)
    print.push({ key, was, on, title: sheet.title, chapter: sheet.chapter })
    if (on) after[key] = sheet
  }
  const out = []
  for (const [key, { title, chapter }] of Object.entries(now.sheets)) {
    if (current[key]) continue
    out.push({ key, title, chapter })
    delete after[key]
  }

  const had = contentsOf(now.sheets)
  after = inPlace(after, had.keys())
  const [before, lists] = [now.contents ? contentsOf(now.sheets) : new Map(), contentsOf(after)]
  for (const item of print) {
    const titles = contentsOf({ ...after, [item.key]: current[item.key] }).get(item.chapter)
    item.follows = titles[titles.indexOf(item.title) - 1]
  }
  const changedLists = [...lists].filter(([name, titles]) => !same(titles, before.get(name))).map(([name, titles]) => ({ name, titles }))
  const listsOut = [...before.keys()].filter((name) => !lists.has(name))
  const kind = now.look.sections ?? 'none' // binders from before have none
  // One list is printed again as a whole. Without chapters it is the same as before there was one.
  const hasFront = now.contents && (now.front || [...had.keys()].every((name) => !name))
  const newFront = changedLists.length > 0 || listsOut.length > 0 || !hasFront
  const front = newFront ? [...lists].map(([name, titles]) => ({ name, titles })) : []
  const contents = kind === 'list' ? front : changedLists
  const sections = {
    none: [],
    name: [...lists.keys()].filter((name) => name && !had.has(name)),
    list: changedLists.map((c) => c.name).filter(Boolean),
  }[kind]
  const sectionsOut = { none: [], name: [...had.keys()].filter((name) => name && !lists.has(name)), list: listsOut.filter(Boolean) }[kind]
  const measures = same(measuring(measuresOf(now.sheets), now.look.units), measuring(measuresOf(after), now.look.units))
    ? []
    : measuresOf(after)

  const chosen = print.filter((item) => item.on)
  const idFor = new Map(records.map((record) => [record.key, idOf(record)]))
  // An index is made from the recipes as they are now, so it cannot be right
  // while an older sheet stays in the binder.
  const older = print.some((item) => item.was && !item.on)
  const upToDate = indexes ? !older : now.indexes && !chosen.length && !out.length
  return {
    print,
    out,
    contents: contents.map((c) => c.name),
    contentsOut: kind !== 'list' ? listsOut : hasFront && had.size && !lists.size ? [''] : [],
    sections,
    sectionsOut,
    measuring: measures.length > 0,
    next: { look: now.look, sheets: after, contents: true, indexes: upToDate, ...(kind === 'list' && { front: true }) },
    only: {
      recipes: chosen.map((item) => idFor.get(item.key)),
      contents,
      sections,
      measuring: measures,
      index: indexes ? Object.keys(after).map((key) => idFor.get(key)) : [],
    },
  }
}
