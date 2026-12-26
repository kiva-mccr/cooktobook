// Purpose: turns a pasted or opened text, with one recipe or hundreds, into
// recipes whose every line has a kind: title, ingredient, step and so on.
//
// Plain rules, no model. No library was found for this. People correct the kinds
// afterwards, so a wrong guess costs a tap, and no line may ever vanish.
//
// Rules and pitfalls:
// - A line is { text, level, list }: `level` is the heading level (0 for none)
//   and `list` is "ol" or "ul", both from Word. Plain text has neither.
// - Heading styles are trusted over looks. Without them, a title is a short line
//   that is followed by amounts.
// - A recipe is { chapter, on, lines }. Its title and the chapter that starts
//   above it are lines like the others, so changing a kind can split a recipe or
//   join it to the one above. That, and which chapter it is in, is regroup().
// - `on` is only set when a person ticks or unticks it. See isOn().
// - `of` on a line (from a photo, see photo-text.js) is passed along untouched.
// - Lines are only ever joined or marked "skip", never dropped.
import { parseLine } from './parse-line.js'

/** What a line can be, with the names people see. */
export const kinds = {
  title: 'Title',
  chapter: 'Chapter',
  heading: 'Heading',
  ingredient: 'Ingredient',
  step: 'Step',
  note: 'Note',
  yield: 'Makes',
  prepTime: 'Prep time',
  cookTime: 'Cook time',
  source: 'From',
  skip: 'Leave out',
}

const labels = [
  ['ingredient', /^(?:the )?(?:ingredients?(?: list)?|you(?:'|’)?(?:ll| will) need|what you need)$/i],
  ['step', /^(?:the )?(?:methods?|directions?|instructions?|steps|procedure|preparation|how to make it)$/i],
  ['note', /^(?:(?:cook|chef|baker|recipe)(?:'|’)?s? )?(?:notes?|tips?)$/i],
]
export const labelOf = (text) => labels.find(([, pattern]) => pattern.test(text.replace(/\s*:$/, '')))?.[0]

const verbs = 'pre-?heat|mix|mash|combine|place|put|add|stir|heat|bake|cook|whisk|beat|pour|pound|cut|cube|drain|bring|simmer|serve|make|melt|let|cover|remove|sift|cream|blend|process|saut[eé]|toss|roll|sprinkle|spread|turn|transfer|fold|knead|divide|set|boil|spoon|arrange|season|wash|peel|soak|brush|grease|line|chill|refrigerate|freeze|repeat|garnish|slice|dice|chop|grate|rinse|store|brown|reduce|take|dissolve|form|shape|stuff|punch|allow|warm|dip|dredge|layer|coat|continue|return|top|strain|marinate|grill|roast|broil|steam|toast|fry|shake|muddle|drop|press|discard|enjoy|crack|open|wrap|scoop|scrape|flip|cool'
const verb = new RegExp(`^(?:${verbs})\\b`, 'i')
/** How a step begins. */
export const cooking = new RegExp(`^(?:${verbs}|in an?|to (?:make|serve)|using|when|while|meanwhile|once|if|after|with an?|on an?|then)\\b`, 'i')
// "1 pound chicken" is an amount, "1 Pound the chicken" and "1 Slice onions." are steps.
const alsoNouns = '(?:pound|cube|slice|roll|roast|drop)\\s+(?!(?:the|a|an|each|every|it|them|all|in|into|out|up|with|together|until|over|on|and)\\b)(?!.*[.!]$)|cream cheese|brown (?:onion|egg|sugar)'
const numbered = new RegExp(`^(?:step\\s*\\d{1,2}\\s*[.):]?\\s+|\\d{1,2}\\s*[.)]\\s+(?![a-z]{1,4}\\.)|\\d{1,2}\\s+(?=(?:${verbs})\\s)(?!${alsoNouns}))`, 'i')
const bullet = /^\s*(?:[•·▢☐◦●▪*]\s*|[-–—]\s+)/u
const makes = /^(?:makes|serves|yields?|servings?|serving size)\b\s*:?\s*/i
const someAmount = /\d|\b(?:one|two|three|four|five|six|eight|ten|twelve|dozen|an? (?:loaf|pan|batch|pie|cake|pitcher|crowd))\b/i
const time = /^(prep(?:aration)?|cook(?:ing)?|bak(?:e|ing))(?: time\b\s*:?|\s*:)\s*(?=(?:about |approx\.? |~)?[\d½¼¾][^.]{0,30}?(?:m|mins?|minutes?|h|hrs?|hours?|days?)\b)/i
const totalTime = /^total(?: time)?\b\s*:?\s*\d/i
const from = /^(?:source|from|recipe (?:from|by)|adapted from|courtesy of|by)\b\s*:?\s+(?=\S)/i
const address = /^(?:https?:\/\/|www\.)\S+$/i
const ruler = /^[-=_*~|:.\s]+$/
const quality = /\b(?:free|vegan|vegetarian|keto|easy|quick|optional|spicy|healthy|favou?rite|best)\b/i
// A part of a recipe, not a recipe, when it is all that a heading says.
const part = /^(?:the )?(?:cake|cakes|frosting|icing|filling|topping|toppings|sauce|dough|crust|glaze|dressing|marinade|assembly|to assemble|garnish|base|batter|syrup|streusel|pastry|crumble|gravy|stuffing|to serve|for serving)$/i
const remark = /^\(.*\)$/
const ends = /[.!?:;)”"]$/

const wordsIn = (text) => text.split(/\s+/).length
// "2 c. Rice" is not two sentences.
const short = /\b(?:c|t|tb|tbs|tbsp|tbsps|tbl|tblsp|tsp|tsps|oz|ozs|fl|lb|lbs|pkg|pkgs|pt|pts|qt|qts|gal|g|gr|kg|ml|in|sm|med|md|lg|approx|temp|no|dr|mr|mrs|st)\./gi
const hasBreak = (text) => /[.!?]["”)]?\s+\p{Lu}/u.test(text.replace(short, ''))
const isSentence = (text) => hasBreak(text) || (/[.!?]$/.test(text.replace(short, '')) && wordsIn(text) > 5)
// Reading a line is slow, and the rules ask about the same one many times.
let read = new Map()
const parsed = (text) => read.get(text) ?? (read.set(text, parseLine(text)), read.get(text))
const isAmount = (text) => !numbered.test(text) && wordsIn(text) <= 22 && !hasBreak(text) && parsed(text).quantity !== null
/** "1 hour before serving, take it out" starts with a number and is no amount. */
const isIngredient = ({ text, list }) => list !== 'ol' && (isAmount(text) || (/^\d+[.)]\s+(?=[\d½¼¾⅓⅔])/.test(text) && isAmount(text.replace(numbered, '')))) && !/^\S+\s+(?:minutes?|mins?|hours?|hrs?|days?|nights?)\b/i.test(text) && !makes.test(text)

const isShort = (text) => wordsIn(text) <= 10 && text.length <= 80
const isName = (text) => {
  const words = text.match(/[\p{L}][\p{L}'’]*/gu) ?? []
  return words.length > 0 && words.filter((w) => /^\p{Lu}/u.test(w)).length >= words.length * 0.6
}
const isLoud = (text) => /\p{Lu}{2}/u.test(text) && text === text.toUpperCase()
const isSection = (text) => parsed(text).kind === 'section'

/** Plain text as lines. Headings and bold written with # and * are understood. */
export function linesOf(text) {
  let gap = false
  const plain = (rest) => rest.replace(/\*\*(?=\S)(.+?)\*\*/g, '$1').replace(/(?<![\p{L}\d])__(?=\S)(.+?)__(?![\p{L}\d])/gu, '$1')
  return text.split(/\r\n|[\n\r\u000b\u2028\u2029]/).flatMap((raw) => {
    const [, marks, rest] = raw.replace(/^\s*(?:>\s*)+/, '').trim().match(/^(#{1,6}(?=\s|$))?(.*)$/s)
    const line = { text: plain(rest).replace(/\s+/g, ' ').trim(), level: marks?.length ?? 0, list: '', gap }
    gap = !line.text
    return line.text ? [line] : []
  })
}

// "Prep: 10 min | Cook: 20 min" is two lines. Text that an email or a PDF broke
// in the middle of a sentence is one.
function tidy(lines) {
  const out = []
  for (const line of lines) {
    const parts = line.text.split(/\s*[|•]\s*/).filter(Boolean)
    if (parts.length > 1 && parts.every((one) => time.test(one) || makes.test(one) || totalTime.test(one))) {
      out.push(...parts.map((text) => ({ ...line, text })))
      continue
    }
    const before = out.at(-1)
    const plain = before && !line.level && !before.level && !line.list && !before.list && !line.gap
    const goesOn = /^[\p{Ll}(]/u.test(line.text) && !isAmount(line.text) && !bullet.test(line.text)
    // Only a line that was full can have been broken.
    const full = before && before.text.length >= 40 && !ends.test(before.text) && !verb.test(line.text) && !isIngredient(before)
    const open = plain && goesOn && (remark.test(line.text) ? isAmount(before.text) : full || (before.text.length >= 40 && /(?:,|\band|\bor|\bthe|\bof)$/.test(before.text)))
    if (open) Object.assign(before, { text: `${before.text} ${line.text}` }, line.of && { of: [...before.of, ...line.of] })
    else out.push({ ...line })
  }
  return out
}

/** Whether amounts follow soon, before anything that starts another recipe. */
function amountsAfter(lines, i) {
  let found = 0
  for (const line of lines.slice(i + 1, i + 9)) {
    if (line.level && !labelOf(line.text)) break
    if (labelOf(line.text) === 'ingredient') return 2
    if (isIngredient(line)) found++
    else if (isSentence(line.text) && found) break
  }
  return found
}

// The heading level that recipes have: the one most often followed by amounts.
function titleLevel(lines) {
  const count = {}
  lines.forEach((line, i) => {
    if (line.level && !labelOf(line.text) && !isSection(line.text) && amountsAfter(lines, i)) count[line.level] = (count[line.level] ?? 0) + 1
  })
  return Number(Object.keys(count).sort((a, b) => count[b] - count[a] || a - b)[0] ?? 0)
}

const mayBeTitle = ({ text, list }) => !list && isShort(text) && !/[.,;:]$/.test(text) && /^[\p{Lu}\d“"'‘]/u.test(text) && ![labelOf, isAmount, isSection].some((is) => is(text)) && ![makes, time, totalTime, from, remark, ruler, address, part, /\d\s*°?\s*[FC]\b/].some((is) => is.test(text))

// Titles and chapters by looks only.
function byLooks(lines) {
  // Blank lines mean nothing if they are between all lines.
  const gaps = lines.filter((l) => l.gap).length < lines.length * 0.85
  const marks = lines.map((line, i) => {
    if (i === 0) return line.list || isSentence(line.text.replace(numbered, '')) || labelOf(line.text) || !isShort(line.text) || (isAmount(line.text) && !(isName(line.text) && parsed(line.text).unit === null && amountsAfter(lines, 0) >= 2)) ? '' : 'title'
    if (!mayBeTitle(line) || (numbered.test(line.text) && (cooking.test(line.text.replace(numbered, '')) || !line.gap))) return ''
    const before = lines[i - 1]
    const apart = (gaps && line.gap) || isLoud(line.text) || (/[.!?]$/.test(before.text) && !isAmount(before.text))
    return apart && (isName(line.text) || (gaps && line.gap)) && amountsAfter(lines, i) >= 2 ? 'title' : ''
  })
  // A name right above a title is a chapter.
  const all = marks.map((mark, i) => (marks[i + 1] === 'title' && (mark || (mayBeTitle(lines[i]) && lines[i].gap && isName(lines[i].text))) ? 'chapter' : mark))
  // But one recipe has no chapters: its first line is the title.
  if (all.filter((mark) => mark === 'title').length === 1 && all[0] === 'chapter') return all.map((mark, i) => (i === 0 ? 'title' : mark && 'note'))
  return all
}

function byLevel(lines, level) {
  // With chapters one level up, a title with nothing under it is still a recipe.
  const chaptersAbove = lines.some((line) => line.level && line.level < level)
  // "Lasagna" with "Sauce" and "Assembly" under it is one recipe in parts.
  const inParts = new Set()
  lines.forEach((line, i) => {
    if (!line.level || line.level >= level) return
    const end = lines.findIndex((l, j) => j > i && l.level && l.level <= line.level)
    const below = lines.slice(i + 1, end < 0 ? undefined : end).filter((l) => l.level === level && !labelOf(l.text))
    if (below.filter((l) => part.test(l.text)).length >= Math.max(1, below.length / 3)) [line, ...below].forEach((l) => inParts.add(l))
  })
  return lines.map((line, i) => {
    if (!line.level || labelOf(line.text)) return ''
    if (inParts.has(line)) return line.level < level ? 'title' : 'heading'
    if (line.level > level) return 'heading'
    if (line.level === level && isSection(line.text) && /^for the /i.test(line.text)) return 'heading'
    const next = lines[i + 1]
    const empty = !next || (next.level && next.level <= level && !labelOf(next.text))
    if (line.level === level && (!empty || chaptersAbove)) return 'title'
    return line.level < level && !empty && amountsAfter(lines, i) ? 'title' : 'chapter'
  })
}

// The kinds of the lines below one title.
function sortLines(lines) {
  let zone = ''
  let cooked = false // a step was seen
  const final = lines.findLastIndex(isIngredient)
  let begun = false // an amount was seen
  let last = ''
  return lines.map((line, i) => {
    const text = line.text.replace(bullet, '')
    const as = (kind, value = text) => ((last = kind), { kind, text: value || text })
    const label = labelOf(text)
    if (label) {
      zone = label
      return as('skip')
    }
    if (line.kind) return as(line.kind, line.kind === 'heading' ? text.replace(/\s*:$/, '') : text)
    if (ruler.test(line.text)) return { kind: 'skip', text: line.text }
    if (address.test(text)) return as('source')
    const [, which] = text.match(time) ?? []
    if (which && wordsIn(text) <= 9) return as(/^prep/i.test(which) ? 'prepTime' : 'cookTime', text.replace(time, ''))
    if (totalTime.test(text)) return as('note')
    if (makes.test(text) && wordsIn(text) <= 9 && someAmount.test(text)) return as('yield', /^serves/i.test(text) ? text : text.replace(makes, (m) => (/^servings?/i.test(m) ? 'Serves ' : '')))
    if (/^(?:notes?|tips?)\s*:\s*\S/i.test(text)) return as('note', text.replace(/^notes?\s*:\s*/i, ''))
    if (zone === 'note') return as('note')
    const early = i < 3 && !cooked && zone === '' && wordsIn(text) <= 10
    if (early && remark.test(text)) return as(quality.test(text) || /\d.*(?:cup|min|serv)/i.test(text) ? 'note' : 'source', text.slice(1, -1).replace(from, '').trim())
    if (early && from.test(text) && !isSentence(text)) return as('source', text.replace(from, ''))
    if (remark.test(text)) return as('note')
    if (!line.list && (isSection(text) || part.test(text))) return as('heading', text.replace(/\s*:$/, ''))
    const bare = text.replace(numbered, '')
    const step = () => ((cooked = true), as('step', bare))
    const cooks = cooking.test(bare)
    if (zone === 'step') return step()
    // Some number their ingredients.
    if (zone === 'ingredient' && (isAmount(bare) || (bare !== text && wordsIn(bare) <= 6 && !cooks))) return (begun = true), as('ingredient', isAmount(bare) ? bare : text.replace(/^\d+[.)]\s+/, ''))
    if (isIngredient({ ...line, text })) return (begun = true), as('ingredient', text.replace(/^\d+[.)]\s+(?=[\d½¼¾⅓⅔])/, ''))
    if (line.list === 'ol' || bare !== text) return step()
    if (cooks && (/[.!]$/.test(text) || wordsIn(text) > 3)) return step()
    if (isSentence(text) || wordsIn(text) > 12) return i < final && !cooked && !begun && zone === '' ? as('note') : step()
    if (!cooks && (last === 'ingredient' || (zone === 'ingredient' && !cooked))) return as('ingredient')
    return cooked ? step() : as('ingredient')
  })
}

/** Sorts lines into recipes. */
export function sortText(raw) {
  read = new Map()
  const lines = tidy(raw)
  const level = titleLevel(lines)
  const marks = level ? byLevel(lines, level) : byLooks(lines)
  const recipes = []
  lines.forEach((line, i) => {
    const mark = marks[i]
    const now = recipes.at(-1)
    const fresh = now?.every((l) => l.kind === 'chapter')
    if (!now || (['title', 'chapter'].includes(mark) && !fresh)) recipes.push([])
    recipes.at(-1).push({ ...line, kind: mark })
  })
  return regroup(
    recipes.map((all) => {
      const top = all.filter((l) => ['title', 'chapter'].includes(l.kind))
      const named = top.map(({ kind, text, of }) => ({ kind, text: kind === 'title' ? text.replace(/^\d{1,2}[.)]\s+(?=\p{L})/u, '').replace(/\s*:$/, '') : text, ...(of && { of }) }))
      const rest = all.filter((l) => !top.includes(l))
      return { lines: [...named, ...sortLines(rest).map((l, i) => (rest[i].of ? { ...l, of: rest[i].of } : l))] }
    }),
  )
}

/**
 * Applies changed kinds. A title or a chapter starts a recipe, and lines without
 * either join the recipe above. A chapter counts until the next one. Neither
 * reaches a recipe that is `apart`: it was brought in later than those above.
 */
export function regroup(recipes) {
  const out = []
  for (const { lines, apart, ...recipe } of recipes) {
    let now
    if (apart) out.push((now = { ...recipe, apart, lines: [] }))
    for (const line of lines) {
      const starts = line.kind === 'title' || line.kind === 'chapter'
      if (!now) {
        now = !starts && out.length ? out.at(-1) : { ...recipe, lines: [] }
        if (now !== out.at(-1)) out.push(now)
      } else if (starts && now.lines.some((l) => l.kind !== 'chapter')) out.push((now = { ...recipe, lines: [] }))
      now.lines.push(line)
    }
  }
  let chapter = ''
  return out.map((recipe) => {
    if (recipe.apart) chapter = ''
    const names = recipe.lines.filter((l) => l.kind === 'chapter').map((l) => l.text)
    // A long name may run over two headings.
    if (names.length) chapter = names.reduce((a, b) => (/(?:,|&|\band)$/i.test(a) ? `${a} ${b}` : b))
    return { ...recipe, chapter }
  })
}

export const titleOf = ({ lines }) => lines.find((l) => l.kind === 'title')?.text ?? ''

/** Whether it gets added: as ticked by hand, or else when it is new. `have` says whether a title is in the app. */
export const isOn = (recipe, have) => recipe.on ?? (titleOf(recipe) !== '' && !have(titleOf(recipe)))

/** How many amounts from a photo are still in doubt. */
export const doubts = ({ lines }) => lines.filter((l) => l.ask && ['ingredient', 'step'].includes(l.kind)).length

/** What a person should look at before adding it, in plain words, or "". */
export function oddity(recipe, have = () => false) {
  const { lines } = recipe
  if (!titleOf(recipe)) return 'No title found'
  const left = doubts(recipe)
  if (left) return left === 1 ? '1 amount needs your eyes' : `${left} amounts need your eyes`
  if (have(titleOf(recipe))) return 'You already have one with this name'
  if (!lines.some((l) => l.kind === 'ingredient')) return 'No ingredients found'
  // Ingredients, a sentence, then a name with amounts again.
  const begun = lines.findIndex((l) => l.kind === 'ingredient')
  const second = lines.some((l, i) => i > begun + 1 && ['ingredient', 'step', 'heading'].includes(l.kind) && (lines[i - 1].kind === 'step' || /[.!]$/.test(lines[i - 1].text)) && mayBeTitle({ text: l.text }) && isName(l.text) && lines.slice(i + 1, i + 4).filter((n) => n.kind === 'ingredient').length >= 2)
  return second ? 'May be two recipes' : ''
}

/** The recipe as makeRecipe() takes it, and its notes as plain text. */
export function typedOf({ chapter, lines }) {
  const all = (kind) => lines.filter((l) => l.kind === kind).map((l) => l.text)
  const ingredients = []
  const steps = []
  lines.forEach((line, i) => {
    if (line.kind === 'ingredient') ingredients.push(line.text)
    if (line.kind === 'step') steps.push(line.text)
    if (line.kind !== 'heading') return
    const next = lines.slice(i + 1).find((l) => ['ingredient', 'step'].includes(l.kind))
    ;(next?.kind === 'ingredient' ? ingredients : steps).push(`${line.text.replace(/:$/, '')}:`)
  })
  const typed = { title: titleOf({ lines }), category: chapter, ingredients: ingredients.join('\n'), steps: steps.join('\n') }
  for (const kind of ['yield', 'prepTime', 'cookTime', 'source']) typed[kind] = all(kind).join(', ')
  // In a drink, "oz" is a fluid ounce.
  if (/\b(?:drinks?|cocktails?|beverages?)\b/i.test(chapter)) typed.kind = 'drink'
  return { typed, notes: all('note') }
}
