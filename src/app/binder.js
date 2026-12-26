// Purpose: knows which sheets are in the printed binder, and which of them are
// new, changed or gone since. No screen and no typesetting here.
//
// Rules and pitfalls:
// - `print` is everything on a recipe's sheet, as text. A sheet is out of date
//   when that text differs, so an edit that prints the same asks for nothing.
//   Ids are left out, because they can change while the sheet does not.
// - The contents sheets are worked out from the titles and chapters of the
//   sheets in the binder, also when a recipe has changed since.
// - With "Name and recipes", a chapter's contents sheet is its section page, in
//   front of the chapter. `sections` are the section pages of either kind, and
//   `contents` only the sheets at the front.
// - `look` holds the whole of a style someone made, not only its id: the binder
//   stays in the style it was printed in, also when that is changed or deleted.
// - Making a PDF only sets `made`. It becomes `now` when the user says that the
//   sheets are in the binder, because a site cannot see the printer.
import * as v from 'valibot'
import { bookPages, byName, measuring, sectionKinds, Units } from '../book/pages.js'
import { Style } from '../book/style.js'
import { isDrink, isWhole } from '../engine/recipe.js'
import { measureNames } from '../engine/weigh.js'
import { idOf } from './books.js'
import { wholeBook } from './store.js'

const Pages = v.strictObject({
  look: v.strictObject({ style: Style, paper: v.picklist(['us-letter', 'a4']), notes: v.array(v.picklist(['story', 'tip', 'warning'])), sections: v.optional(v.picklist(sectionKinds), 'none'), units: v.optional(Units) }),
  // One for each recipe, by the key of its record.
  sheets: v.record(v.string(), v.strictObject({ title: v.string(), chapter: v.string(), measures: v.picklist(measureNames), kind: v.optional(v.picklist(['food', 'drink'])), print: v.string() })),
  contents: v.boolean(), // false: printed before there was a contents sheet for each chapter
  indexes: v.boolean(), // whether they are up to date
})
export const Binder = v.strictObject({ now: v.nullable(Pages), made: v.nullable(Pages), changed: v.pipe(v.string(), v.isoTimestamp()) })

const lookOf = ({ style, paper, notes, sections = 'none', units }) => ({ style, paper, notes, sections, ...(units && { units }) })

function sheetsOf(records, look) {
  if (!records.length) return {}
  const recordOf = new Map(records.map((record) => [idOf(record), record]))
  const { chapters } = bookPages(wholeBook(records), { ...look, binding: 'binder' })
  return Object.fromEntries(
    chapters.flatMap(({ name, recipes }) =>
      recipes.map(({ id, print, notes, ingredients, steps, ...rest }) => {
        const place = new Map([...ingredients, ...steps].map((row, i) => [row.id, i]))
        const plain = (rows) => rows.map(({ id, ...row }) => (row.swaps ? { ...row, swaps: row.swaps.map(({ to, ...swap }) => swap) } : row))
        const sheet = { chapter: name, ...rest, ingredients: plain(ingredients), steps: plain(steps), notes: notes.map((n) => ({ ...n, on: isWhole(n) ? n.on : place.get(n.on) })) }
        const { key, book } = recordOf.get(id)
        return [key, { title: rest.title, chapter: name, measures: book.recipes[0].measures, ...(isDrink(book.recipes[0]) && { kind: 'drink' }), print: JSON.stringify(sheet) }]
      }),
    ),
  )
}

/** The binder when all of these recipes are printed as a whole book. */
export const wholeBinder = (records, look) => ({ look: lookOf(look), sheets: sheetsOf(records, look), contents: true, indexes: true })

function contentsOf(sheets) {
  const chapters = new Map()
  for (const { title, chapter } of Object.values(sheets)) chapters.set(chapter, [...(chapters.get(chapter) ?? []), title])
  return new Map([...chapters].map(([name, titles]) => [name, titles.sort(byName)]))
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const measuresOf = (sheets) => Object.values(sheets).map(({ title, measures, kind }) => ({ title, measures, ...(kind && { kind }) })).sort((a, b) => byName(a.title, b.title))

/**
 * What to print and take out so that the binder `now` holds these recipes. `off`
 * are the keys of recipes to leave for later, and `indexes` whether to print
 * those too. `next` is the binder afterwards, and `only` goes to makePdf().
 */
export function binderChanges(now, records, { off = [], indexes = false } = {}) {
  const current = sheetsOf(records, now.look)
  const after = { ...now.sheets }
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

  const [before, lists] = [now.contents ? contentsOf(now.sheets) : new Map(), contentsOf(after)]
  for (const item of print) {
    const titles = contentsOf({ ...after, [item.key]: current[item.key] }).get(item.chapter)
    item.follows = titles[titles.indexOf(item.title) - 1]
  }
  const changedLists = [...lists].filter(([name, titles]) => !same(titles, before.get(name))).map(([name, titles]) => ({ name, titles }))
  const listsOut = [...before.keys()].filter((name) => !lists.has(name))
  const kind = now.look.sections ?? 'none' // binders from before have none
  const had = contentsOf(now.sheets)
  const inFront = (name) => kind !== 'list' || !name
  const sections = { none: [], name: [...lists.keys()].filter((name) => name && !had.has(name)), list: changedLists.map((c) => c.name).filter(Boolean) }[kind]
  const sectionsOut = { none: [], name: [...had.keys()].filter((name) => name && !lists.has(name)), list: listsOut.filter(Boolean) }[kind]
  const measures = same(measuring(measuresOf(now.sheets), now.look.units), measuring(measuresOf(after), now.look.units)) ? [] : measuresOf(after)

  const chosen = print.filter((item) => item.on)
  const idFor = new Map(records.map((record) => [record.key, idOf(record)]))
  // An index is made from the recipes as they are now, so it cannot be right
  // while an older sheet stays in the binder.
  const older = print.some((item) => item.was && !item.on)
  const upToDate = indexes ? !older : now.indexes && !chosen.length && !out.length
  return {
    print,
    out,
    contents: changedLists.map((c) => c.name).filter(inFront),
    contentsOut: listsOut.filter(inFront),
    sections,
    sectionsOut,
    measuring: measures.length > 0,
    next: { look: now.look, sheets: after, contents: true, indexes: upToDate },
    only: { recipes: chosen.map((item) => idFor.get(item.key)), contents: changedLists, sections: kind === 'name' ? sections : [], measuring: measures, index: indexes ? Object.keys(after).map((key) => idFor.get(key)) : [] },
  }
}
