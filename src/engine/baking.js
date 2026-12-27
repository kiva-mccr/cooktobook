// Purpose: what to do differently in the oven, or on the stove, when a recipe is
// made bigger or smaller: the temperature, the pans and when to start checking.
//
// Our own, because no library or formula does this. The advice is from America's
// Test Kitchen (each batch in its own pan keeps the recipe's temperature and
// time), KitchenAid (check a smaller batch 20% sooner), Goldring Center for
// Culinary Medicine (one deeper pan: about 25°F lower, and longer) and
// foodsafety.gov (165°F for poultry and casseroles).
//
// Rules and pitfalls:
// - Never work out a new baking time. Kiva decided this: it could leave meat
//   undercooked. It only says when to start checking.
// - Never guess. The temperature and time are only named when the recipe has
//   exactly one of each. Otherwise the text points to the steps.
// - A time counts only in a sentence that has nothing else in it than baking for
//   that long, and only when no later sentence may go on cooking. Lists of words
//   to look out for always leak, so when in doubt, add none and name no number.
// - Canning goes by the clock, so it gets no advice at all.
// - "Twice as many" pans, never "2 pans": the recipe may already use two.
// - The recipe's own words never change.
import { ovenIn } from './metric.js'

const oven = /(?<!\b(?:dutch|toaster|fryer) )\boven\b/i
const notBaking = /\b(?:baking[ -](?:soda|powder|sheets?|dish(?:es)?|pans?|trays?|tins?|stones?|steel|paper|parchment|cups?|racks?|chocolate|potato(?:es)?)|roasting (?:pans?|tins?|racks?)|bake ?ware|no-bake|bake sale|baking day)\b/gi
const aroundBaking = /\b(?:(?:before|after|while|when|until|to|for|ready for) (?:baking|roasting)|(?:ready|time|want|plan|going) to bake)\b/gi
// "Roast" is often the meat: "rub the roast with salt".
const bakes = /\bbak(?:e|es|ing)\b|(?:^|[,;:(]\s*|\b(?:and|then|them|it)\s+)roast(?:ing)?\b(?! (?:is|has|with|to|from|out)\b)/i
const appliance = /\b(?:air[ -]?fr(?:y|yer)|microwave|waffle|bread (?:machine|maker)|griddle|grill|stove ?top|smoker|(?:slow|pressure) cooker|crock ?-?pot|instant pot|electric skillet|sous vide|coals|campfire|flame|dry pan)\b/i

const wordNumbers = { an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }
const number = '\\d+[ -]\\d/\\d|\\d/\\d|\\d+(?:\\.\\d+| ?[½¼¾⅓⅔])?|[½¼¾⅓⅔]'
const time = new RegExp(`(?<![\\d/.,½¼¾⅓⅔])(${number})(?: ?(?:-|–|to|or) ?(${number}))? ?-?(min(?:ute)?s?|h(?:ou)?rs?)(?![\\p{L}\\d])`, 'giu')
const unit = /(?:\b|(?<=\d))(?:min(?:ute)?s?|h(?:ou)?rs?)\b/gi
const parts = { '½': 1 / 2, '¼': 1 / 4, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3 }
const valueOf = (typed) =>
  typed.replace(/[½¼¾⅓⅔]/, (sign) => ` ${parts[sign]}`).trim().split(/[ -]+/).reduce((sum, part) => sum + (part.includes('/') ? part.split('/')[0] / part.split('/')[1] : Number(part)), 0)

const blank = (words) => '_'.repeat(words.length)
// Writes a time in one way, "an hour and 20 min." as "80 minutes", and any oven temperature as TT.
const inOneWay = (text) =>
  text
    .replace(/\s+/g, ' ')
    .replace(/⁄/g, '/')
    .replace(notBaking, blank)
    .replace(aroundBaking, blank)
    .replace(/(?:\b[2-5]\d[05] ?(?:-|–|to|or) ?)?\b[1-5]\d[05](?! ?(?:g|grams?|ml|min(?:ute)?s?|h(?:ou)?rs?)\b|\d) ?(?:[°º·]|deg(?:ree)?s?\b\.?)? ?(?:[FC]\b|fahrenheit|celsius)?/gi, 'TT ')
    .replace(/\b(?<!half )(an|one|two|three|four|five|six) (?=(?:hours?|hrs?)\b)/gi, (_, word) => `${wordNumbers[word.toLowerCase()]} `)
    .replace(/(?<![\d/.,-] ?)(\d\d?) ?(?:hours?|hrs?)\b\.?,? ?(?:and )?(\d\d?) ?min(?:ute)?s?\b/gi, (_, hours, minutes) => `${hours * 60 + Number(minutes)} minutes`)
    .replace(/(?<![\d/.,-] ?)(\d\d) ?min(?:ute)?s?\.? ?(?:-|–|to) ?(\d) ?(?:hours?|hrs?)\b(?! ?(?:and\b|\d))/gi, (_, minutes, hours) => `${minutes} to ${hours * 60} minutes`)
    .replace(/(?<![\d/.,-] ?)(\d) ?(?:hours?|hrs?)\.? ?(?=(?:-|–|to) ?\d[^.]{0,5}(?:hours?|hrs?)\b)/gi, '$1 ')

/** 95 becomes "1 h 35 min". */
function say(minutes) {
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60]
  if (minutes < 60 || (minutes < 90 && rest)) return `${minutes} min`
  return `${hours} h${rest ? ` ${rest} min` : ''}`
}

// "18 min. per pound" is one sentence, and "45 min. Cool." two.
const sentencesOf = (steps) => steps.flatMap(({ id, text }) => text.split(/\n+/).flatMap((line) => inOneWay(line).split(/(?<=[.;!?]) +(?<!\b(?:mins?|hrs?|degs?)\. +(?=[a-z\d&+/(]))/)).map((words) => ({ id, words })))

// Words between "bake" and the time that make it the time of something else
const ofElse = /\b(?:chill|refrigerat|fridge|freez|marinat|cool|rest|leav|let\b|wait|tent\b|serv|after|soak|heated|stir|bast|check|prep|total|over\b|turn|flip|rotat|rise|rising|risen|stand|sit\b|reduc|lower|cover|uncover|foil|lid\b|meanwhile|then\b|more\b|longer|another|extra|additional|first|per\b|each|every|sides?\b|half\b|once\b|using|add\b|wrap|under\b|maybe|last\b|fill\b|thaw|proof|boil|through\b|pour|remov)/i
const joined = /(?:[\d½¼¾⅓⅔]|\b(?:and|plus|to|or|than|between|half|a|one|two|three|four|five|six|ten|fifteen|twenty|thirty|forty|fifty|of)|[&+]) ?[-–—,/~&+]? ?$/i
const mayFollow = /^[ ).,;]*(?:$|(?:or )?(?:un)?till?\b|(?:or so|@|TT|at|on|in|depending|reversing|rotating|turning)\b)/i
// What later sentences may not say when the time is all of the baking
const goesOn = /\b(?:bak(?:e|ing)|cook|broil\w*|roast|toast|brown(?! sugar)|crisp|melt|uncover|foil|lid|flip|rotate|stuffed|frozen|lbs?|pounds?|continue|last|heat|off|more|longer|another|additional|TT)\b/i
const outOfOven = /\b(?:remove|take|taking|out|from)\b[^.]*\boven\b/i
const resting = /\b(?:cool|rest|stand|sit|chill|refrigerat\w*|let|leave|set aside|store|keeps?|freeze|wait|serve|serving)\b/i

/** The baking step and its shortest time in minutes, or null when no step is about baking. */
function bakingIn(sentences) {
  const all = sentences.filter(({ words }) => bakes.test(words) && !appliance.test(words) && (words.search(unit) >= 0 || oven.test(words) || /TT|^\W*(?:bake|roast)\b/i.test(words)))
  const isOven = all.some(({ words }) => /\bbak(?:e|es|ing)\b/i.test(words)) || sentences.some(({ words }) => oven.test(words) || /TT/.test(words))
  if (!all.length || !isOven) return null
  const { id, words } = all.at(-1)
  const step = { id, minutes: null }
  if (all.length > 1 || sentences.filter((one) => bakes.test(one.words)).length > 1) return step
  const times = [...words.matchAll(time)]
  if (times.length !== 1 || words.match(unit).length !== 1) return step
  const [{ 0: typed, 1: first, 2: second, 3: name, index }] = times
  const between = words.slice(words.search(bakes), index)
  const after = words.slice(index + typed.length)
  if (index < words.search(bakes) || ofElse.test(between) || joined.test(between.replace(/TT ?[-–—,]? ?$/, '')) || !mayFollow.test(after) || /\b(?:per|each|every|sides?|batch|then|continue|broil\w*|cover\w*|uncover\w*|foil|lid|more|longer|another|lbs?|pounds?)\b|\d/i.test(after)) return step
  const at = sentences.indexOf(all[0])
  const isClear = sentences.every((one, i) => {
    const hasTime = one.words.search(unit) >= 0
    if (i < at) return !(hasTime && oven.test(one.words))
    return i === at || (!hasTime && outOfOven.test(one.words)) || !(goesOn.test(one.words) || (oven.test(one.words) && !outOfOven.test(one.words)) || (hasTime && !resting.test(one.words)))
  })
  const [low, high] = [valueOf(first), second ? valueOf(second) : Infinity]
  const minutes = Math.round(low * (/^h/i.test(name) ? 60 : 1))
  return isClear && low <= high && minutes >= 3 && minutes <= 1440 ? { id, minutes } : step
}

const simmers = /\b(?:simmer(?:s|ed|ing)?|brais(?:e|es|ing)|(?:bring|brought|comes?|return)\b[^.]*\bboil|cook(?:ed)? down)\b/i
// Here the time is what makes it safe, or right.
const byTheClock = /\b(?:jars?|cann(?:ing|er)|process|pressure|instant pot|rolling boil|candy|thermometer|boil (?:for )?(?:exactly |about )?(?:1|one|a) min)/i
const meat = /\b(?:chicken|turkey|duck|goose|beef|pork|lamb|veal|sausages?|meat|meatballs?|ham|hamburger)\b/i
const onlyTaste = /\b(?:chicken|turkey|beef|pork|veal|ham|meat)[ -](?:stock|broth|bouillon|base|gravy|fat|tenderi[sz]er|seasoning)\b/gi
const eachAlone = /\b(?:cookies?|biscuits?|scones?|muffins?|cupcakes?|popovers?|cookie sheets?|baking sheets?|pizzas?)\b/i
const times = { 2: 'Twice', 3: '3 times' }

/**
 * What to say under the step `on` for `batch` times the recipe: a `title`, with
 * `rows` of [name, text] or only a `text`. Null when there is nothing to say.
 * `measured` shows a temperature in the reader's own units.
 */
export function bakingFor({ steps, ingredients, title = '' }, batch, measured = (text) => text) {
  if (batch === 1) return null
  const more = batch > 1
  const sentences = sentencesOf(steps)
  const temperature = ovenIn(steps.map((step) => step.text.replace(notBaking, blank)))
  const baking = bakingIn(sentences)
  const hasMeat = ingredients.some((line) => meat.test(line.replace(onlyTaste, '')))
  if (!temperature && !baking) {
    const on = sentences.findLast(({ words }) => simmers.test(words))?.id
    if (!on || steps.some(({ text }) => byTheClock.test(text) || appliance.test(text))) return null
    const poultry = hasMeat ? ' Poultry needs 165°F (74°C) in the center.' : ''
    return { on, title: `Cooking this ${more ? 'bigger' : 'smaller'} batch`, text: `${more ? 'A fuller pot takes longer to heat and to cook down.' : 'A smaller amount heats and cooks down faster.'} Go by how it looks, not by the clock.${poultry}` }
  }
  const inOven = steps.findLastIndex(({ text }) => (oven.test(text) || /\bpreheat/i.test(text)) && !outOfOven.test(text))
  const on = baking?.id ?? (steps.findLast(({ text }, i) => i > inOven && /\bcook\b/i.test(text)) ?? steps[inOven] ?? steps.findLast(({ text }) => bakes.test(text)))?.id
  if (!on) return null
  const minutes = baking?.minutes
  const start = minutes && say(more ? minutes : Math.floor(minutes * 0.8))
  const rows = [
    ['Oven', temperature ? `${measured(temperature)}, the same as for one batch.` : 'As in the steps, the same as for one batch.'],
    ['Pans', Number.isInteger(batch) ? `${times[batch] ?? `${batch} times`} as many, each as full as before.` : `${more ? 'Bigger or more' : 'Smaller or fewer'}, each filled as deep as before.`],
    ['Time', more
      ? `Start checking at ${start || 'the time in the steps'}. A fuller oven can take a few minutes longer.`
      : `Start checking ${start ? `at ${start}, a little early` : 'a little before the time in the steps'}. Less food can be done sooner.`],
  ]
  if (more && !eachAlone.test([title, ...steps.map((step) => step.text)].join(' '))) rows.push(['One pan', 'If it all goes in one deeper pan, set the oven about 25°F (15°C) lower and bake longer. Go by the center, not by the clock.'])
  if (hasMeat) rows.push(['Safe', 'Poultry and casseroles need 165°F (74°C) in the center.'])
  return { on, title: `Baking this ${more ? 'bigger' : 'smaller'} batch`, rows }
}
