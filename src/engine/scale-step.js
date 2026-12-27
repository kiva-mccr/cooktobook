// Notes: scale-step.js.md
import pluralize from 'pluralize'
import { allUnits, convert, parseLine, vague } from './parse-line.js'
import { readRow } from './recipe.js'
import { harmless, scaleLine } from './scale.js'

const wordNumber = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve'
const begins = new RegExp(
  `(?<![\\p{L}\\d.,/⁄¼-¾⅐-⅞-]|\\d\\s)(?:\\.?\\d|[¼-¾⅐-⅞]|(?:${wordNumber}|three-quarters|two-thirds|half an?|an?(?: half)?)(?=[\\s-][\\p{L}\\d]))`,
  'giu',
)
// Amounts in words, as digits.
const values = Object.fromEntries(wordNumber.split('|').map((word, i) => [word, i + 1]))
const portionOf = { half: '1/2', third: '1/3', quarter: '1/4' }
const inDigits = [
  [
    new RegExp(`^(${wordNumber}) and (?:a|one)[ -](half|third|quarter)(?= )`, 'i'),
    (_, n, part) => `${values[n.toLowerCase()]} ${portionOf[part.toLowerCase()]}`,
  ],
  [/^(?:an?|one)[ -](half|third|quarter)(?: of a(?= cup)| an?)?(?= )/i, (_, part) => portionOf[part.toLowerCase()]],
  [/^two[ -]thirds(?: of a(?= cup)| an?)?(?= )/i, () => '2/3'],
  [/^three[ -]quarters(?: of a(?= cup)| an?)?(?= )/i, () => '3/4'],
  [
    new RegExp(`^(${wordNumber}) (to|or) (${wordNumber})(?= )`, 'i'),
    (_, a, to, b) => `${values[a.toLowerCase()]} ${to} ${values[b.toLowerCase()]}`,
  ],
  [/^an?(?= (?:\p{L}+ )?(?:egg|onion)\b)/iu, () => '1'],
  [new RegExp(`^(${wordNumber})(?= \\d)`, 'i'), (_, n) => String(values[n.toLowerCase()])],
]
const reach = 240
const size = 'extra-large|large|medium|small|whole|big'
const filler = new RegExp(
  `^(?:of|the|your|each|this|that|remaining|reserved|rest|leftover|more|additional|extra|other|room|temperature|${size}|hot|boiling|warm|lukewarm|cold|iced?|cool|chilled|fresh|freshly|dried|ripe|good|plain|melted|softened|unmelted|chopped|minced|diced|sliced|grated|shredded|crushed|crumbled|mashed|sifted|toasted|packed|peeled|beaten|cooked|drained|finely|coarsely|roughly|thinly|lightly|well)$`,
  'i',
)
const goesOn =
  /^(?:and|or|with|to|in|into|onto|on|over|until|for|at|then|plus|from|by|if|as|but|while|so|per|each|evenly|together|well|all|around|through|just|is|are|was|has|have|should|will|you|that|which|separately|slowly|gradually|gently|aside|before|after|when|not|too|here|again|also|if|one|two|using|along|inside|between|across|alternately|lightly|directly|thin|fine|lengthwise|crosswise|according|cut|go|goes|about)$/i
// "1 cup corn kernels", when there is a measure
const forms = /^(?:pieces|halves|kernels|chunks|florets|leaves|cubes)$/i
const wasDone = /(?<!flavou?r|cover|coat|bas|season|reserv)(?:ed|ly)$/i
const pieces = /^(?:cloves?|stalks?|slices?|ribs?|heads?|sprigs?|leaf|leaves|strips?|ears?)$/i
// "24 oz jar marinara sauce"
const container = /^[\s-]+(?:bags?|bottles?|box(?:es)?|cans?|cartons?|containers?|jars?|packs?|packages?|packets?|tins?|tubs?)(?=\s)/i
// "1 cup minus 1 tbsp"
const lessThat = /^\s+(?:minus|less)\s+(?=[\d¼-¾⅐-⅞]|(?:an?|one|two)\s)/i
// "On a tortilla", "1 wrapper": what follows is for one of them.
const onOne =
  /\b(?:an?|one|1|cent(?:er|re) of(?: the)?)\s+(?:\p{L}+\s+)?(?:tortilla|wrapper|bun|shell|pita|cr[eê]pe|cookie|cracker|skewer|square|circle|round|patty|pancake|sandwich|roll|slice of bread)\b|\brepeat (?:with|using|for) (?:the )?(?:remaining|rest|other)\b/iu
const eggParts = /^(?:yolks?|whites?)$/i
const everyTime = /\b(?:at a time|apiece|per|each|every|a piece)\b/i
const vessel =
  /^[\s-]*(?:(?:capacity|heavy|large|small|medium|deep|covered|glass|round|square|nonstick|dutch|baking|sauce|soup|casserole|measuring|slow|stock|mixing|oven-?proof|shallow)[\s-]*)*(?:saucepans?|pans?|pots?|bowls?|dish(?:es)?|oven|casseroles?|skillets?|cookers?|measures?|measurers?|scoops?|ladles?|ramekins?|jugs?|jars?|molds?|tins?|capacity|kettles?|stockpots?|sauté|processors?)\b/i

const abbreviated = /(?<=[\d¼-¾⅐-⅞]\s?(?:c|tb?sps?|tbs|tb|t|oz|ozs|lbs?|pkgs?|qts?|pts?|g|kg|ml))\.(?=\s)/giu
// These are always food. A rack, a loaf or a leaf shape may not be.
const packs = ['bag', 'bottle', 'box', 'can', 'carton', 'container', 'envelope', 'jar', 'pack', 'package', 'packet', 'tin', 'stick']

// "one 10 ounce cake"
const sizeOfOne = new RegExp(`(?:\\d|\\b(?:${wordNumber}|an?))\\s*\\(?$`, 'i')
const notInAll = /\b(?:each|every|per)\b(?:(?!,|\sand\s).)*$|\b(?:by the|(?:half|thirds?|quarters?) of)\s*(?:about\s*)?$/i
// "Top each roll with 1 slice of ham, 2 pickles": also further on in the sentence.
const forEach = /\b(?:each|every|per)\b(?! (?:addition|time|batch|layer|side|minute|few))/i
const nutrition = /\bcalories\b|\bper serving\b|\b(?:saturated|cholesterol|carbohydrates?|sodium|protein|fiber)\s*:/i
// "Top with 1 tbsp cream" is for one plate, when the list has far more.
const portions = /\b(?:spoon|drop|dollop|garnish|wrap|top|fill|stuff|ladle|serve|float|scoop|dip|spread)\b[^,]*$/i

const isMeasured = /^[\s-]*(?:cups?|c|tbsps?|tablespoons?|tsps?|teaspoons?|sticks?|oz|ounces?|lbs?|pounds?|g|grams?|kg|ml)\b/i
const same = (word) => pluralize.singular(word.toLowerCase())
const wordsIn = (text) => [...text.matchAll(/[\p{L}\d&'’]+/gu)].map((m) => ({ word: m[0], at: m.index, end: m.index + m[0].length }))
const isMeasure = (unit) => ['volume', 'mass'].includes(allUnits[unit]?.type)
const isBulk = (unit) => isMeasure(unit) || packs.includes(unit)

// A short name in a step is often short for a longer one in the list, such as
// "onions" for "green onions". With these words before it, it is another food.
const nuts = 'peanut|almond|cashew|hazelnut|pecan|walnut|pistachio|macadamia|nut|seed|sunflower|soy'
const otherFoods = {
  butter: new RegExp(`^(?:${nuts}|apple|pumpkin|cocoa|shea|cookie)$`),
  cream: /^(?:sour|ice|clotted|coconut)$/,
  milk: new RegExp(`^(?:${nuts}|coconut|oat|rice|hemp|dry|dried|powdered|malted)$`),
  salt: /^(?:garlic|onion|celery|seasoned|seasoning)$/,
  water: /^(?:rose|flower|blossom|coconut|soda|sparkling|tonic)$/,
}
// "Soy" is soy sauce, but "tomatoes" are not tomato sauce, nor "cream" cream cheese.
const lastWordLeftOut =
  /^(?:(?!(?:.* )?cream cheese).* cheese|(?:.* )?vanilla extract|(?:.* )?(?:soy|worcestershire|hoisin|tabasco|sriracha|teriyaki|ponzu|barbecue|bbq|marinara|alfredo|enchilada) sauce)$/

/**
 * What the steps can name: "brown sugar" and "sugar" for a line with "dark brown
 * sugar", "Parmesan" for "Parmesan cheese", "2 cloves garlic" for "4 garlic cloves".
 */
export function namesOf(lines) {
  const names = new Map()
  for (const line of lines) {
    if (line.swap === 'make' || !line.ingredient) continue
    for (const one of line.ingredient.split(/\s+(?:or|and)\s+|[,/()]/i)) {
      const words = wordsIn(one).map(({ word }) => same(word))
      const canBeShorter = words.length > 1 && (pieces.test(words.at(-1)) || lastWordLeftOut.test(words.join(' ')))
      for (const way of canBeShorter ? [words, words.slice(0, -1)] : [words])
        for (const i of way.keys()) {
          const name = way.slice(i).join(' ')
          if (otherFoods[name]?.test(way[i - 1])) continue
          names.set(name, [...(names.get(name) ?? []), line])
        }
    }
  }
  return names
}

/**
 * The food that `text` begins with: { start, end, lines }, or null. `lines` is
 * null when the words go on as another food, such as "flour mixture".
 */
function foodAt(text, names, hasUnit) {
  const words = wordsIn(text.split(/[,;:.!?()]/)[0])
  for (let i = 0; i < words.length; i++) {
    for (let n = Math.min(5, words.length - i); n > 0; n--) {
      const lines = names.get(
        words
          .slice(i, i + n)
          .map(({ word }) => same(word))
          .join(' '),
      )
      if (!lines) continue
      let last = i + n - 1
      // "1 tsp pepper" is not from "1 bell pepper".
      if (hasUnit && n === 1 && /^pepper$/i.test(words[i].word) && lines.every(({ unit, quantity }) => !unit && quantity !== null))
        return null
      const next = words[last + 1]?.word ?? ''
      // "2 egg yolks", and "4 garlic cloves" for "4 cloves garlic"
      if ((same(words[last].word) === 'egg' && eggParts.test(next)) || (pieces.test(next) && lines.some(({ unit }) => unit === same(next))))
        last++
      const after = words[last + 1]?.word
      const { end } = words[last]
      return {
        start: words[i].at,
        end,
        lines: !after || goesOn.test(after) || wasDone.test(after) || (hasUnit && forms.test(after)) ? lines : null,
      }
    }
    if (!filler.test(words[i].word)) return null
  }
  return null
}

/** All that the list has of a food, in `unit`. Infinity when that cannot be told. */
const totalOf = (lines, unit) =>
  lines.reduce((sum, line) => {
    const most = line.quantityMax ?? line.quantity ?? 0
    if (unit === line.unit) return sum + most
    return isMeasure(unit) && allUnits[unit].type === allUnits[line.unit]?.type ? sum + convert(most, line.unit, unit) : Infinity
  }, 0)

/**
 * The amount at a number in a step: null when it is none or has to stay, { end, left }
 * when it is not scaled, and { end, now } with the new amount. `clean` is the text
 * without its harmless numbers, and just as long.
 */
function amountAt(index, step) {
  const { text, clean, names, by, rules } = step
  const before = clean
    .slice(Math.max(0, index - reach), index)
    .split(/[.;!?]\s/)
    .at(-1)
  // "one 10 ounce cake", "8 x 100 g"
  if (sizeOfOne.test(before) || /(?<!\p{L})[x×]\s*$/iu.test(before)) return null
  const said = clean.slice(index, index + reach).split(/[;:!?]|\.\s+(?=\p{Lu})/u)[0]
  if (/^\d{2,3}\s?C\b|^\d{7}/.test(said)) return null // 40C
  const [words, digits] = inDigits.find(([pattern]) => pattern.test(said)) ?? []
  let clause = words ? said.replace(words, digits) : said
  const isBetween = /\bbetween\s$/i.test(before)
  if (isBetween) clause = clause.replace(/^([\d.]+) and (?=\d)/, '$1  -  ')
  // Places in `clause` are this much further on than in the text.
  const shift = clause.length - said.length

  const { quantity, unit, marks } = parseLine(clause)
  const amounts = marks.filter((m) => m.part === 'quantity' || m.part === 'unit')
  if (quantity === null || amounts[0]?.part !== 'quantity' || amounts[0].start > 0) return null
  if (allUnits[unit]?.type === 'length' || unit === 'splash') return null
  const startsWithA = /^an?\s/i.test(clause)
  let { end } = amounts.at(-1)
  if (unit && text[index + end - shift] === '.' && clean[index + end - shift] === ' ') end++
  const at = (place) => index + place - shift

  const minus = clause.slice(end).match(lessThat)
  if (minus) {
    const second = amountAt(at(end + minus[0].length), step)
    return second && { end: second.end, left: text.slice(index, second.until ?? second.end), until: second.until }
  }
  const holder = isMeasure(unit) ? (clause.slice(end).match(container)?.[0].length ?? 0) : 0
  if (holder && foodAt(clause.slice(end + holder), names, true)) end += holder
  // "½ cup each milk and sugar"
  const all = clause.slice(end).match(/^\s+each(?:\s+of)?(?=\s+\p{L})/iu)?.[0].length ?? 0
  const eachFood = all > 0 && foodAt(clause.slice(end + all), names)
  const after = clause.slice(end)
  const food = foodAt(after, names, unit !== null)

  // "A slice" and "a tortilla" are for one piece, and "a pinch" is as good as any.
  if (startsWithA && (vague.includes(unit) || !isBulk(unit))) return null
  if (/^an? /i.test(said) && !unit && !food?.lines) return null
  if (!food && (unit ? vague.includes(unit) || vessel.test(after) : true)) return null
  if (/^(?:ful\b|-)/.test(after)) return null
  if (!unit && quantity < 1 && (!food?.lines || /s$/i.test(after.slice(0, food.end)) || /^\s+(?:of|the)\b/i.test(after))) return null
  if (!eachFood && everyTime.test(after.split(/[,.;]|\s(?:and|then)\s/)[0])) return null
  if (notInAll.test(before)) return null
  if (!food && !isBulk(unit)) return null
  // Not a measure: "160C", "a teaspoon" as a tool, "3g fat".
  if (!food && (startsWithA || (unit === 'cup' && quantity >= 50) || nutrition.test(text))) return null

  const next = after.match(/^(?:\s+[\p{L}'’-]+){1,3}/u)?.[0].split(/\s(?:and|to|in|into|with|for|until|or|on|over)(?:\s|$)/i)[0].length ?? 0
  const until = at(end + (food?.lines ? food.end : Math.max(next, food?.end ?? 0)))
  const left = { end: at(end), left: text.slice(index, until).trim(), until }
  if (!food?.lines || (!eachFood && forEach.test(before + after.split(/[.;!?]\s/)[0])) || onOne.test(text)) return left
  if (!unit && /^\s+(?:of|the)\b/i.test(after)) return left
  // "½ ground beef": the list has it in pounds.
  if (!unit && !food.lines.some((line) => line.quantity !== null && !isBulk(line.unit))) return null
  const total = totalOf(food.lines, unit)
  if (portions.test(before) && total !== Infinity && quantity <= total / 4) return left
  const inList = food.lines.map((line) => ({ line, ...scaleLine(line, by, rules.measures) }))
  // "Salt" or "butter, for the pan": the step holds the only amount.
  const isOpen = inList.some(({ line, flag }) => line.quantity === null && !flag)
  if (!isOpen && (!inList.some(({ lead }) => lead !== undefined) || quantity > total * 1.05)) return left

  // With a unit only the amount changes. Without one the food does too: "2 eggs".
  const cut = end + (unit ? 0 : food.end)
  const original = clause.slice(0, cut) + (unit ? ` ${after.slice(food.start, food.end)}` : '')
  const made = scaleLine(readRow({ original }, rules), by, rules.measures)
  if (made.lead === undefined) return left
  const now = unit ? made.before : made.before + made.after
  return { end: at(cut), now: isBetween ? now.replace(' to ', ' and ') : now, until }
}

// "Cut in ½ cup butter" is an amount, and "cut in 4 wedges" is not.
const isCutIn = (found, rest) => /^cut in\s/i.test(found) && isMeasured.test(rest.at(-1).slice(rest.at(-2)).slice(found.length))

/**
 * A step for `by` batches: { parts, left }. A part is text as written, or { text }
 * for a new amount. `left` are the amounts that a cook has to look at. `rules`
 * are those of the recipe, from rulesOf().
 */
export function scaleStep(text, lines, by, rules) {
  // No recipe has this, and reading it would freeze the page.
  if (/\d{40}/.test(text)) return { parts: [text], left: [] }
  const names = namesOf(lines)
  // The same length, so that places stay right.
  const clean = text
    .replace(harmless, (found, ...rest) => (/^each|\beach$/i.test(found) || isCutIn(found, rest) ? found : '#'.repeat(found.length)))
    .replace(abbreviated, ' ')
  const parts = []
  const left = []
  let [from, seen] = [0, 0]
  for (const { index } of clean.matchAll(begins)) {
    const found = index >= seen && amountAt(index, { text, clean, names, by, rules })
    if (!found) continue
    seen = found.end
    if (!found.now) left.push(found.left)
    else {
      parts.push(text.slice(from, index), { text: found.now })
      from = found.end
    }
  }
  return { parts: [...parts, text.slice(from)].filter(Boolean), left: [...new Set(left)] }
}
