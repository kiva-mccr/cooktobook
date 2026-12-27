// Notes: parse-line.js.md
import { convertUnit, extractMeasurements, parseIngredient, unitsOfMeasure } from 'parse-ingredient'
import { findBrand } from './brands.js'

export const partNames = ['quantity', 'unit', 'brand', 'ingredient', 'preparation']

const count = (short, plural, alternates = []) => ({ short, plural, alternates, type: 'count' })

const more = (id, alternates) => ({ ...unitsOfMeasure[id], alternates: [...unitsOfMeasure[id].alternates, ...alternates] })
const volume = (short, plural, conversionFactor, alternates = []) => ({ short, plural, alternates, type: 'volume', conversionFactor })

// Also other words. They have no weight, because their size varies.
const amountsInName = {
  bulb: count('bulb', 'bulbs'),
  cube: count('cube', 'cubes'),
  dollop: count('dollop', 'dollops'),
  drizzle: count('drizzle', 'drizzles'),
  grind: count('grind', 'grinds', ['grinding', 'grindings']),
  knob: count('knob', 'knobs'),
  leaf: count('leaf', 'leaves'),
  pat: count('pat', 'pats'),
  pouch: count('pouch', 'pouches'),
  rack: count('rack', 'racks'),
  rasher: count('rasher', 'rashers'),
  sachet: count('sachet', 'sachets'),
  scoop: count('scoop', 'scoops'),
  shake: count('shake', 'shakes'),
  sleeve: count('sleeve', 'sleeves'),
  smidgen: count('smidgen', 'smidgens'),
  sprinkle: count('sprinkle', 'sprinkles', ['sprinkling', 'sprinklings']),
  square: count('square', 'squares', ['sq.', 'sqs.']),
  squeeze: count('squeeze', 'squeezes'),
  teacup: count('teacup', 'teacups'),
  tub: count('tub', 'tubs'),
  tube: count('tube', 'tubes'),
}

const extraUnits = {
  tablespoon: more('tablespoon', [
    'T.',
    'Tbs',
    'Tbs.',
    'tbs',
    'tbs.',
    'Tbsps',
    'tbsps',
    'TBSP',
    'tblsp',
    'tblsp.',
    'Tb',
    'Tb.',
    'tbl',
    'tbl.',
    'tblspn',
    'tbspn',
    'table spoon',
    'table spoons',
    'tablespoonfuls',
    'tablespoonsful',
  ]),
  teaspoon: more('teaspoon', ['t.', 'tsps', 'tsps.', 'tspn', 'tea spoon', 'tea spoons', 'teaspoonful', 'teaspoonfuls', 'teaspoonsful']),
  cup: more('cup', ['cupful', 'cupfuls', 'cupsful']),
  gram: more('gram', ['gr', 'gr.', 'gm', 'gms', 'gramme', 'grammes']),
  kilogram: more('kilogram', ['kilo', 'kilos', 'kgs']),
  ounce: more('ounce', ['ozs', 'ozs.']),
  liter: more('liter', ['litre', 'litres']),
  milliliter: more('milliliter', ['cc', 'mls']),
  'fluid ounce': more('fluid ounce', [
    'fl. oz.',
    'fl. oz',
    'fl oz.',
    'fl.oz.',
    'fl.oz',
    'fl ozs',
    'fl. ozs',
    'fl. ozs.',
    'fl. ounce',
    'fl. ounces',
    'fl ounces',
  ]),
  pint: more('pint', ['pts', 'pts.']),
  carton: more('carton', ['ctn', 'ctn.']),
  dozen: more('dozen', ['doz', 'doz.']),
  package: more('package', ['pk', 'pk.']),
  ...amountsInName,
  dessertspoon: volume('dsp', 'dessertspoons', unitsOfMeasure.teaspoon.conversionFactor.us * 2, [
    'dsp.',
    'dessert spoon',
    'dessert spoons',
    'dessertspoonful',
    'dessertspoonfuls',
  ]),
  gill: volume('gill', 'gills', unitsOfMeasure.pint.conversionFactor.us / 4),
  'half pint': volume('half pint', 'half pints', unitsOfMeasure.pint.conversionFactor.us / 2, ['half-pint', 'half-pints']),
  'half gallon': volume('half gallon', 'half gallons', unitsOfMeasure.gallon.conversionFactor.us / 2, ['half-gallon', 'half-gallons']),
  barspoon: count('barspoon', 'barspoons', ['bar spoon', 'bar spoons', 'bar-spoon', 'bar-spoons', 'bsp', 'bsp.']),
  bottle: count('bottle', 'bottles'),
  centiliter: volume('cl', 'centiliters', 10, ['cL', 'cl.', 'centilitre', 'centilitres']),
  envelope: count('envelope', 'envelopes', ['env', 'env.']),
  fillet: count('fillet', 'fillets'),
  handful: count('handful', 'handfuls'),
  jar: count('jar', 'jars'),
  jigger: count('jigger', 'jiggers'),
  loaf: count('loaf', 'loaves'),
  packet: count('packet', 'packets'),
  part: count('part', 'parts'),
  rib: count('rib', 'ribs'),
  sheet: count('sheet', 'sheets'),
  shot: count('shot', 'shots'),
  slice: count('slice', 'slices'),
  splash: count('splash', 'splashes'),
  stalk: count('stalk', 'stalks'),
  strip: count('strip', 'strips'),
  tin: count('tin', 'tins'),
}
export const allUnits = { ...unitsOfMeasure, ...extraUnits }
export const convert = (quantity, from, to) => convertUnit(quantity, from, to, { additionalUOMs: extraUnits })
const options = {
  additionalUOMs: extraUnits,
  ignoreUOMs: ['large', 'medium', 'small', 'lg', 'med', 'sm', 'lg.', 'med.', 'md.', 'sm.'],
  round: false,
}

// Too vague to weigh.
export const vague = ['pinch', 'dash', 'dollop', 'drizzle', 'drop', 'grind', 'handful', 'shake', 'smidgen', 'sprinkle', 'squeeze']
// Units that hold something, so "1 (14 oz) can" is 14 oz of it.
const containers = ['bag', 'bottle', 'box', 'can', 'carton', 'container', 'envelope', 'jar', 'loaf', 'pack', 'package', 'packet', 'tin']
const sized = [...containers, ...Object.keys(amountsInName)]

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const unitNames = Object.entries(allUnits)
  .filter(([id]) => !['large', 'medium', 'small'].includes(id))
  .flatMap(([id, unit]) => [id, unit.short, unit.plural, ...unit.alternates].map((name) => [name, id]))
  .sort((a, b) => b[0].length - a[0].length)
const unitId = (word) => unitNames.find(([name]) => name.toLowerCase() === word.toLowerCase())[1]
const measuredWord = `(?:${unitNames
  .filter(([, id]) => ['volume', 'mass'].includes(allUnits[id].type))
  .map(([name]) => escape(name))
  .join('|')})(?![\\p{L}-])`
const oneUnit = '(?:cup|tablespoon|teaspoon|pint|quart|gallon|lit(?:er|re)|gram|ounce|pound)\\b'
const wordsToo = Object.values(amountsInName)
  .flatMap((unit) => [unit.short, unit.plural, ...unit.alternates].map(escape))
  .join('|')
const unitWord = `(?:${unitNames.map(([name]) => escape(name)).join('|')})(?![\\p{L}])`

const number = String.raw`(?:\d+\s+\d+\s*[/⁄]\s*\d+|\d+\s*[/⁄]\s*\d+|\d*\s?[¼-¾⅐-⅞]|\d+(?:\.\d+)?|\.\d+)`
const range = `${number}(?:\\s*(?:-|–|—|to|or)\\s*${number})?`

const words = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
}
const measured = new RegExp(`(?<!\\p{L})(?:${measuredWord}|sticks?(?!\\p{L}))`, 'iu')
// An amount somewhere in the line: "2 cups", "one and a half cups", "2 sifted cups".
const unplaced = new RegExp(
  `(?:[\\d¼-¾⅐-⅞]|(?<!\\p{L})(?:half|${Object.keys(words).join('|')}))\\s*(?:(?<=\\s)[\\p{L}.]+\\s+)?(?<!\\p{L})${measuredWord}`,
  'iu',
)
// A second amount in words that was not added up: "one pound half an ounce flour",
// "one cup sugar, less two tablespoons". Not "1 pound carrots, about two cups".
const inWords = `(?:${Object.keys(words).join('|')}|\\p{L}+teen|twenty|half|quarter|\\d+)`
const secondInWords = new RegExp(
  `(?:^[\\s,/]*(?:(?:and|&)\\s+)?|,\\s*(?:and\\s+)?|(?<!\\p{L})(?:plus|minus|less)\\s+(?:about\\s+)?)(?:an?|(?:an?\\s+)?${inWords}(?:(?:[\\s-]|\\s+(?:to|or)\\s+)(?:${inWords}|hundred|thirds?|quarters))?(?:\\s+an?)?)\\s+(?!pinch|dash|drop)${measuredWord}`,
  'iu',
)
const start = String.raw`(?<=^[\s•*·▢☐-]*(?:(?:about|approximately|around)\s+)?)`
const loose = /heaping|heaped|scant|generous|rounded|overflowing|good(?!-)/i
const between =
  'heaping|heaped|scant|generous|rounded|overflowing|good|level|full|firmly packed|lightly packed|loosely packed|tightly packed|well-packed|packed|extra-large|large|medium-size|good-size|medium|small|lg\\.?|med\\.?|sm\\.?|thick|thin|big|fat'

// Also "1️⃣", but not "™", which belongs to a brand.
const emoji = /(?:[\d#*]\ufe0f?\u20e3|(?![©®™])[\p{Extended_Pictographic}\p{Regional_Indicator}✓][\p{Emoji_Modifier}\ufe0f\u200d]*)+/gu
export const withoutEmoji = (text) => text.replace(emoji, ' ')

// Tidied copy of the line in which every character remembers where it came from.
function tidy(line) {
  let chars = [...Array(line.length).keys()].map((i) => ({ c: line[i], from: i, to: i + 1 }))
  const replace = (pattern, to) => {
    const text = chars.map((x) => x.c).join('')
    const next = []
    let last = 0
    const spans = []
    for (const match of text.matchAll(pattern)) {
      const end = match.index + match[0].length
      next.push(...chars.slice(last, match.index))
      const span = { from: chars[match.index].from, to: chars[end - 1].to }
      for (const c of to(...match)) next.push({ c, ...span })
      spans.push(span)
      last = end
    }
    chars = [...next, ...chars.slice(last)]
    return spans
  }
  replace(emoji, () => ' ')
  replace(/[\u00a0\u2009\u202f\t]/g, () => ' ')
  // "1 000 g" is a thousand. "2 400 g cans" are two cans, so only zeros count.
  replace(new RegExp(`(?<=(?<!(?:[\\d¼-¾⅐-⅞-]|–|—|\\b(?:to|or))\\s?|[.,/⁄])\\d{1,3}) (?=000\\s?${measuredWord})`, 'giu'), () => '')
  // The library misses units typed without a space, such as "180g".
  replace(new RegExp(`[\\d¼-¾⅐-⅞](?=${unitWord})`, 'giu'), (digit) => `${digit} `)
  // "2# flour" is pounds. "10# can", "#10 can" and "31/40# shrimp" are sizes.
  if (!/^\D*\d\d+\s*[/⁄]\s*\d\d+\s*#/.test(line))
    replace(
      new RegExp(
        `(?<=^[\\s•*·▢☐-]*(?:(?:about|approximately|around)\\s+)?${range}\\s?)#(?:s(?!\\p{L}))?(?=\\s*(?:\\p{L}|\\d+\\s*oz))(?!.*(?<!\\p{L})(?:cans?|tins?|shrimps?|prawns?|scallops?)(?!\\p{L}))`,
        'giu',
      ),
      () => ' lb ',
    )
  replace(new RegExp(`${start}half-(?=(?:pint|gallon)(?!\\p{L}))`, 'giu'), () => '1/2 ')
  // "2. c. flour": a stray dot. "3. cup sugar" is more likely line 3 of a list.
  replace(new RegExp(`(?<=^[\\s•*·▢☐-]*${range})\\.\\s*(?!${oneUnit})(?=${measuredWord}(?! of ))`, 'giu'), () => ' ')
  replace(new RegExp(`${start}one[ -]half(?=\\s)`, 'giu'), () => '1/2')
  replace(/(?<=^\s*\d+)\s?[x×]\s?(?=\d)/giu, () => ' ')
  replace(new RegExp(`${start}half (?:an? )?(?=\\p{L})`, 'giu'), () => '1/2 ')
  replace(new RegExp(`(${start}|(?<=\\d (?:to|or) ))(${Object.keys(words).join('|')})(?=[\\s-])`, 'giu'), (_, __, word) =>
    String(words[word.toLowerCase()]),
  )
  // "one pound four ounces", but not "1 pound four ounce steaks"
  replace(
    new RegExp(
      `(?<=(?<!\\p{L})${measuredWord},?\\s+(?:(?:and|plus|&|\\+)\\s+)?)(?:one|(?:${Object.keys(words).join('|')})(?!\\s+${oneUnit}))(?=\\s+${measuredWord})`,
      'giu',
    ),
    (word) => String(words[word.toLowerCase()]),
  )
  replace(new RegExp(`${start}an?(?! (?:${wordsToo}) of \\d)(?= (?:(?:${between}),? )*(?:${unitWord}|\\d))`, 'giu'), () => '1')
  replace(/(?<=\d) (?:and|&) (?=\d+[/⁄]\d)/g, () => ' ')
  // "1-1/2 cups" is one and a half, not a range.
  replace(/(?<![\d/⁄.])(\d+)\s?-\s?(?=(\d+)[/⁄](\d+))/g, (all, whole, top, bottom) => (+top < +bottom ? `${whole} ` : all))
  replace(/ \+ (?=[\d¼-¾⅐-⅞])/g, () => ' plus ')
  replace(/(?<=\d)- (?=(?:to|or) )/g, () => ' ')
  const skipped = replace(new RegExp(`(?<=${number}[\\s-])(?:(?:${between}),? )+(?=${unitWord})`, 'giu'), () => '')
  return { text: chars.map((x) => x.c).join(''), chars, skipped }
}

// Words that say what was done to an ingredient, when they come before it.
const adverbs = 'finely|coarsely|roughly|thinly|thickly|very|freshly|lightly|well|firmly|tightly|loosely|gently|diagonally|cooled|not too'
const done =
  'washed and dried|chopped|minced|diced|sliced|slivered|grated|shredded|flaked|crushed|crumbled|mashed|melted|softened|sifted|toasted|packed|peeled|seeded|pitted|cored|cubed|julienned|trimmed|squeezed|beaten|cooked|drained|rinsed|halved|quartered|cleaned|washed|shelled|shucked|defrosted|thawed|hulled|stemmed|torn|snipped|cracked|puréed|pureed|chilled|skinned|deveined|husked|unpeeled|unsifted'
const beforeIngredient = new RegExp(`^(?:(?:(?:${adverbs}|and|or),? )*(?:${done})(?:,? (?:and |or |but )?|$))+`, 'iu')

// Words that end the ingredient even without a comma.
const afterIngredient =
  /\s+(?:to taste|or to taste|to (?:garnish|serve|decorate|finish)|in bulk|for (?:the|every|each|\w+ing)|as needed|if needed|if necessary|at room temperature|for (?:a )?(?:\w+ )?(?:garnish|pan|topping|coating|decoration|serving|sprinkling|frying|rolling|dusting|greasing)|plus (?:more|extra|additional|\d)|(?:or|and) more|cut (?:into|in|crosswise|lengthwise|on)|such as|like|if|to yield|plus a (?:little|few|bit)|with (?:its|their|the)|in (?:their|its)|from (?:about )?\d)(?=\W|$)|\s+[–—-]\s+|\s*[,;(]/iu

const describing =
  /(?:^|\s)(?:rich|light|boneless|skinless|skin-on|bone-in|fresh|ripe|firm|large|small|medium|dry|dried|cold|hot|warm|lean|thick|thin|whole|unsalted|unsweetened|low-sodium|sweet|white|red|green|raw|frozen|canned|plain|young|tender|cooked|peeled|seedless|good-quality|best-quality|high-quality|homemade)$/i

// "butter (or margarine)" and "ghee, clarified butter or canola oil", but not
// "or to taste", "minced or sliced" or "preferably Bosc or Anjou".
const otherChoice = new RegExp(
  `^(?!(?:preferably|such as|like|either|about|cut|optional|torn|if|see|${done}|${adverbs})\\b)[^,(;\\d]*(?:, )?\\bor (?!(?:to|more|less|enough|as|so|if|until|use|other|cut|torn|${done})\\b)\\p{L}`,
  'iu',
)

// The cake that is called pound cake. "1 pound cake flour" is a weight.
const poundCake = new RegExp(`^${range}\\s+pound cakes?(?=\\s*(?:$|[,;(]|mix(?!\\p{L})))`, 'iu')

// "20 square wrappers", "1 leaf lettuce" and "1 cube steak" have no unit.
const isName = (unit, quantity, said, after) =>
  Object.hasOwn(amountsInName, unit) &&
  (/^\s*(?:[,;]|$)|^\s+of\s+\d/.test(after) ||
    (said.endsWith(unit) &&
      (quantity > 1 ||
        said.endsWith('-square') ||
        /^[\s-]+(?:lettuce|lard|steak|onion|piece|block|bottle|cake|(?:\p{L}+ )?(?:dish|pan|tin|sheet))(?!\p{L})/iu.test(after))))

const convertible = (a, b) => allUnits[a]?.conversionFactor && allUnits[b]?.conversionFactor && allUnits[a].type === allUnits[b].type

// What may stand between an ingredient and an amount at the end. Anything else
// can be another kind or a second food: "sugar - brown, 1 cup".
const settled = new RegExp(
  `^(?:[\\s,()]*(?:${adverbs}|and|${done}|divided|optional|(?:or )?to taste|at room temperature|room temperature)(?!\\p{L}))*(?: for [^,;(]+)?[\\s,()]*$`,
  'iu',
)
const startsAmount = new RegExp(`^(?:(?:about|approximately|around) )?(?:[\\d.¼-¾⅐-⅞]|(?:an?|half|${Object.keys(words).join('|')}) )`, 'i')

// "tahini (1 c)" or "flour, 2 cups", read as "1 c tahini" and "2 cups flour".
// Null when the end of the line is not an amount and nothing else.
function amountLast(original, brands) {
  const from = original.match(/^[\s•*·▢☐-]*/)[0].length
  for (const cut of original.matchAll(/\s*(?:(\()|(?<!\d),|,(?=\s)|\s[–—-](?=\s))\s*/g)) {
    const at = cut.index + cut[0].length
    const front = original.slice(from, cut.index)
    if (/[\d¼-¾⅐-⅞]/.test(front)) return null
    if (!front || original.length - at > 40 || !startsAmount.test(original.slice(at))) continue
    const [, amount, unsure] = original.slice(at).match(cut[1] ? /^(.*?)\s*(\?)?\s*\)[\s.]*$/ : /^(.*?)\s*(\?)?\s*$/) ?? []
    if (!amount) continue
    const read = parseLine(`${amount} ${front}`, { moved: true, ...brands })
    const isAmount = (m) => m.start < amount.length
    // The amount holds nothing but numbers and units, and maybe the writer's own
    // second measure: "2 cups (240 g)", not "1 cup (brown)".
    const whole = read.marks.every((m) => ['quantity', 'unit'].includes(m.part) === isAmount(m) && (!isAmount(m) || m.end <= amount.length))
    const extra = amount.slice(read.marks.findLast(isAmount)?.end)
    if (
      read.quantity === null ||
      !read.unit ||
      !read.ingredient ||
      !whole ||
      !(read.also || read.size ? /^\.?(?:\s*\([^)]*\))?$/ : /^\.?$/).test(extra)
    )
      continue
    if (unsure && !read.doubts.includes('inexact measure')) read.doubts.push('inexact measure')
    const named = read.marks.find((m) => m.part === 'ingredient')
    if (!read.doubts.length && !settled.test(withoutEmoji(`${amount} ${front}`.slice(named.end))))
      read.doubts.push('more than one ingredient')
    const move = (m) => {
      const by = isAmount(m) ? at : from - amount.length - 1
      return { ...m, start: m.start + by, end: m.end + by }
    }
    return { ...read, original, marks: read.marks.map(move).sort((a, b) => a.start - b.start) }
  }
  return null
}

/** The text a line has marked as this part. */
export const saidAs = ({ original, marks }, part) =>
  marks
    .filter((m) => m.part === part)
    .sort((a, b) => a.start - b.start)
    .map((m) => original.slice(m.start, m.end))
    .join(' ')

/** The marks without the text from start to end, and without loose punctuation. */
export function cutOut(original, marks, { start, end }) {
  const trimmed = (m) => {
    let { start: from, end: to } = m
    while (from < to && /[\s,;)]/.test(original[from])) from++
    while (to > from && /[\s,;(]/.test(original[to - 1])) to--
    return { ...m, start: from, end: to }
  }
  return marks
    .flatMap((m) =>
      m.end <= start || m.start >= end
        ? [m]
        : [trimmed({ ...m, end: Math.max(m.start, start) }), trimmed({ ...m, start: Math.min(m.end, end) })],
    )
    .filter((m) => m.end > m.start)
}

/** A line that is being read: its text, what is known of it so far, and what the steps below need. */
function startLine(original) {
  const { text, chars, skipped } = tidy(original)
  const result = {
    original,
    kind: 'ingredient',
    quantity: null,
    quantityMax: null,
    unit: null,
    size: null, // what one container holds: { quantity, unit }
    also: null, // the writer's own second measure: { quantity, unit }
    brand: '',
    ingredient: '',
    preparation: '',
    marks: [],
    doubts: [],
  }
  const doubt = (why) => result.doubts.includes(why) || result.doubts.push(why)
  const mark = (part, from, to) => {
    while (from < to && /\s/.test(text[from])) from++
    while (to > from && /[\s,;]/.test(text[to - 1])) to--
    if (from === to) return ''
    const span = { part, start: chars[from].from, end: chars[to - 1].to }
    result.marks.push(span)
    return original.slice(span.start, span.end)
  }
  const measures = extractMeasurements(text, options)
  const measureAt = (index) => measures.find((m) => m.startIndex === index)
  const skip = (index, pattern) => index + (text.slice(index).match(pattern)?.[0].length ?? 0)
  const prepare = (said) => (result.preparation = [result.preparation, said].filter(Boolean).join(', '))
  const markMeasure = (m) => {
    const size = text.slice(m.startIndex, m.endIndex).match(new RegExp(`^${range}`, 'iu'))?.[0].length ?? 0
    mark('quantity', m.startIndex, m.startIndex + size)
    mark('unit', skip(m.startIndex + size, /^[\s-]+/), m.endIndex)
  }
  return { original, text, chars, skipped, result, doubt, mark, prepare, measureAt, skip, markMeasure }
}

/** Step 1: the amount at the start. Returns where it ends, and the measure if it is one. */
function readAmount({ text, result, doubt, mark, measureAt, skip, markMeasure }) {
  let at = skip(0, /^[\s•*·▢☐-]*(?:(?:about|approximately|around) )?/i)
  const measure = measureAt(at)
  const isFood =
    measure &&
    isName(
      measure.unitOfMeasureID,
      measure.quantity2 ?? measure.quantity,
      text.slice(at, measure.endIndex).toLowerCase(),
      text.slice(measure.endIndex),
    )
  const first = isFood || poundCake.test(text.slice(at)) ? undefined : measure
  const bare = text.slice(at).match(new RegExp(`^${range}(?![\\p{L}\\d])`, 'iu'))
  const lonely = text
    .slice(at)
    .match(
      new RegExp(
        `^(?:an? )?(?:(?:small|large|few|big|good-size|generous) )*(?!(?:${wordsToo})(?! of \\p{L}))(${unitWord})(?= (?:of )?\\p{L})`,
        'iu',
      ),
    )
  const fromSome = text.slice(at).match(new RegExp(`^(?:\\p{L}+ ){1,3}(?:of|from) (?:about )?(${range})(?= )`, 'iu'))

  if (first) {
    result.quantity = first.quantity
    result.quantityMax = first.quantity2
    result.unit = first.unitOfMeasureID
    markMeasure(first)
    at = first.endIndex
    // "4 1/2-ounce slices" is 4 slices or 4½ ounces.
    // "2-14 oz cans" and "2 1/4 oz packages" are 2 packages, not a range or 2¼ oz.
    const said = text.slice(at - (first.endIndex - first.startIndex), at)
    const packages = new RegExp(
      `^[\\s-]*(?:(?:${between}) )*(?:${containers.join('|')}|pkg|pouch|sachet|sleeve|tub|tube)(?:s|es)?\\b`,
      'i',
    ).test(text.slice(at))
    if (/^\d+ \d+[/⁄]\d+-/.test(said) || (packages && /^\d+(?:\s?[-–]\s?\d| \d+[/⁄]\d)/.test(said))) doubt('two readings of the number')
    // "1 cup plus 2 tbsp", "2 lb 3 oz"
    for (;;) {
      const joined = skip(at, /^,?\s*(?:plus|and|\+|&)\s+/i)
      const more = measureAt(joined === at ? skip(at, /^\s+/) : joined)
      if (!more) break
      if (convertible(result.unit, more.unitOfMeasureID) && !result.quantityMax && !more.quantity2) {
        result.quantity += convert(more.quantity, more.unitOfMeasureID, result.unit)
      } else doubt('two amounts')
      markMeasure(more)
      at = more.endIndex
    }
    // "A pound and a half", "1 kilo and ½"
    if (/^,?\s+(?:and|&)\s+(?:(?:an?|one|two|three)[\s-])?(?:half|thirds?|quarters?|[\d¼-¾⅐-⅞])/i.test(text.slice(at))) doubt('two amounts')
  } else if (bare) {
    const [parsed] = parseIngredient(`${bare[0]} x`, options)
    result.quantity = parsed.quantity
    result.quantityMax = parsed.quantity2
    mark('quantity', at, at + bare[0].length)
    at += bare[0].length
    // Line 3 of a list, or three cups: "3. cup of sugar", "1. flour, 2 cups". Or
    // "2% milk, 1 cup".
    if (/^\s*[.)%]/.test(text.slice(at)) && measured.test(text.slice(at))) doubt('two readings of the number')
  } else if (lonely) {
    result.unit =
      unitNames.find(([name]) => name === lonely[1])?.[1] ?? unitNames.find(([name]) => name.toLowerCase() === lonely[1].toLowerCase())[1]
    mark('unit', at + lonely[0].length - lonely[1].length, at + lonely[0].length)
    at += lonely[0].length
  } else if (fromSome) {
    // "Juice of 1 lemon"
    const [parsed] = parseIngredient(`${fromSome[1]} x`, options)
    result.quantity = parsed.quantity
    result.quantityMax = parsed.quantity2
    const numberAt = at + fromSome[0].length - fromSome[1].length
    result.preparation = mark('preparation', at, numberAt)
    mark('quantity', numberAt, at + fromSome[0].length)
    at += fromSome[0].length
  }
  return { at, first }
}

/** Step 2: a package size, or the writer's own second measure. Returns where it ends. */
function readSize({ text, result, doubt, mark, measureAt, skip }, at) {
  const open = skip(at, /^\s*[(/]?\s*(?:(?:about|approximately|around|or|each|scant|generous) )*/i)
  const second = measureAt(open)
  const bracket = /[(/]/.test(text.slice(at, open))
  if (!second || !(bracket || result.unit === null || /\bor\b/i.test(text.slice(at, open)))) return at
  const close = bracket ? skip(second.endIndex, /^[^()/]*\)|^(?:\s+each)?/) : second.endIndex
  const held = text.slice(close).match(new RegExp(`^[\\s,-]*(?:(?:${between}) )*(${unitWord})`, 'iu'))
  const holder = held && !isName(unitId(held[1]), result.quantity, held[0].toLowerCase(), text.slice(close + held[0].length)) && held
  const size = { quantity: second.quantity, unit: second.unitOfMeasureID }
  const each = /\beach\b/i.test(text.slice(at, close))
  if (result.unit === null) {
    result.size = size
    if (holder) {
      result.unit = unitId(holder[1])
      mark('unit', close + holder[0].length - holder[1].length, close + holder[0].length)
      at = close + holder[0].length
    } else at = close
  } else {
    if (sized.includes(result.unit)) {
      result.size = size
      // "2 cans (28 ounces)" may mean each can or both together.
      if (result.quantity !== 1 && !each) doubt('each or in total')
    } else if (allUnits[result.unit].type === 'count' && result.unit !== 'stick' && result.quantity !== 1 && !each)
      doubt('each or in total')
    else if (result.unit !== 'stick' && !/\d/.test(text.slice(second.endIndex, close))) {
      result.also = each ? { ...size, quantity: size.quantity * result.quantity } : size
      // "1 pound (450 g)" says it twice, "1 pound/4 ounces" is two different weights.
      if (allUnits[size.unit].type === 'mass' && convertible(size.unit, result.unit)) {
        const ratio = convert(result.also.quantity, size.unit, result.unit) / result.quantity
        if (ratio < 0.85 || ratio > 1.15) doubt('two amounts')
      }
    }
    at = close
  }
  if (second.quantity2) doubt('two amounts')
  return at
}

/** Step 3: the ingredient, then the preparation. Returns where the name starts and ends. */
function readFood({ original, text, chars, skipped, result, doubt, mark, prepare, skip }, at, first) {
  // "1 packed cup". In "8 oz Gruyère, about 2 packed cups" it is part of what follows.
  const reached = chars[at]?.from ?? original.length
  for (const { from, to } of skipped) {
    const said = original.slice(from, to).trimEnd()
    if (from >= reached || !/packed/i.test(said)) continue
    result.marks.push({ part: 'preparation', start: from, end: from + said.length })
    prepare(said)
  }
  if (first && !result.also) at = skip(at, new RegExp(`^[\\s-]*(?:${containers.join('|')})s?(?= )`, 'i'))
  const next = skip(at, /^[\s,.-]*(?:\([^)]*\)\s*)?(?:of (?:the )?)?/i)
  if (loose.test(text.slice(at, next))) doubt('inexact measure')
  // "1 cup (cooked) rice"
  const aside = text
    .slice(at, next)
    .match(/\(((?!(?:or|plus|about|see|optional|approximately|an?|half|one|two|three|four)\b)[^)\d]*\p{L}{3}[^)\d]*)\)/iu)
  if (aside) {
    const from = at + text.slice(at).indexOf(aside[1])
    prepare(mark('preparation', from, from + aside[1].length))
  }
  at = next
  const lead = text.slice(at).match(beforeIngredient)
  if (lead && lead[0].length < text.length - at && !/^[,;(]/.test(text.slice(at + lead[0].length))) {
    prepare(mark('preparation', at, at + lead[0].length))
    at += lead[0].length
  }
  const rest = text.slice(at)
  let cut = rest.search(afterIngredient)
  // "roast boneless, skinless chicken": a comma after a describing word does not
  // end the ingredient.
  while (cut > 0 && /^\s*, \p{L}/u.test(rest.slice(cut)) && describing.test(rest.slice(0, cut))) {
    const from = cut + rest.slice(cut).match(/^\s*, /)[0].length
    const next = rest.slice(from).search(afterIngredient)
    cut = next < 0 ? -1 : from + next
  }
  const orAmount = rest.search(new RegExp(`,? or (?:about )?(?:${number}|an? ${unitWord})`, 'iu'))
  if (orAmount > 0 && (cut < 0 || orAmount < cut)) cut = orAmount
  const end = cut < 0 ? text.length : at + cut
  result.ingredient = mark('ingredient', at, end)
  if (end < text.length) {
    const from = skip(end, /^[\s,;–—-]+/)
    prepare(mark('preparation', from, text.length))
  }
  return { at, end }
}

function readBrand({ original, result }, brands) {
  const named = result.marks.find((m) => m.part === 'ingredient')
  const brand = named && findBrand(original, named.start, named.end, brands)
  if (brand) {
    result.marks = cutOut(original, result.marks, brand)
    result.marks.push({ part: 'brand', ...brand })
    result.brand = original.slice(brand.start, brand.end)
    result.ingredient = saidAs(result, 'ingredient')
    result.preparation = saidAs(result, 'preparation')
  }
}

/** "2 cups flour (300 g)": the writer's own weight, after the name. */
function readOwnWeight({ text, result, measureAt, skip }, end) {
  const tail = skip(end, /^\s*\(/)
  const own = tail > end && measureAt(tail)
  if (
    own &&
    own.unitType === 'mass' &&
    !own.quantity2 &&
    allUnits[result.unit]?.type === 'volume' &&
    !result.also &&
    /^\s*\)/.test(text.slice(own.endIndex))
  ) {
    result.also = { quantity: own.quantity, unit: own.unitOfMeasureID }
  }
}

/** Step 4: what could be read another way. */
function findDoubts({ text, result, doubt, measureAt, skip }, at, end) {
  const isMeasured = ['volume', 'mass'].includes(allUnits[result.unit]?.type)
  if (/\d(?!\d*(?:\.\d+)?(?:%| percent))/.test(result.ingredient)) doubt('number left over')
  if (isMeasured && secondInWords.test(text.slice(at).replace(/\((?!plus)[^)]*\)/gi, ''))) doubt('two amounts')
  const after = text.slice(end).replace(/^[\s,;(]+/, '')
  if (/\b(?:or|and\/or)\b/i.test(result.ingredient) || otherChoice.test(after)) doubt('a choice of ingredients')
  if (result.unit && !/half and half/i.test(result.ingredient) && /\s(?:and|with)\s|\s[&+]\s/i.test(result.ingredient))
    doubt('more than one ingredient')
  if (new RegExp(`^(?:plus|and|\\+) (?:about )?${number}`, 'iu').test(after)) doubt('two amounts')
  if (
    new RegExp(`(?:^|[,;]\\s*|\\s)(?:plus|minus|less|\\+) (?:about )?(?:${number}|an? (?!${wordsToo})${unitWord})`, 'iu').test(
      text.slice(end).replace(/\([^)]*\)/g, ''),
    )
  )
    doubt('two amounts')
  const listed = isMeasured && measureAt(skip(end, /^\s*[,;]\s*/))
  if (listed && ['volume', 'mass'].includes(listed.unitType)) doubt('two amounts')
  if (/^(?:heaping|heaped|scant|generous|rounded)\b/i.test(after)) doubt('inexact measure')
  if ([...text.slice(0, at).matchAll(/(\d+)[/⁄](\d+)/g)].some(([, top, bottom]) => +top > +bottom)) doubt('two readings of the number')
  if (/^each\b/i.test(result.ingredient)) doubt('more than one ingredient')
  if (result.quantityMax !== null && result.quantityMax <= result.quantity) doubt('two readings of the number')
  if (/\d,\d{1,2}(?!\d)/.test(text)) doubt('two readings of the number')
  if (!result.ingredient || /^(?:extra-large|large|medium|small)$/i.test(result.ingredient)) doubt('no ingredient found')
  if (result.quantity === 0) doubt(result.quantityMax ? 'inexact measure' : 'no amount')
}

/** What cannot be true is not kept as an amount: "2-1 oz squares", "1 (0 oz) can". */
function dropImpossible({ result, doubt }) {
  if (result.quantityMax !== null && result.quantityMax < result.quantity) result.quantityMax = null
  for (const measure of ['size', 'also']) {
    if (result[measure] && !(result[measure].quantity > 0)) {
      result[measure] = null
      doubt('two readings of the number')
    }
  }
  for (const amount of ['quantity', 'quantityMax']) if (!Number.isFinite(result[amount] ?? 0)) result[amount] = null
}

/** `known` and `brand` are explained at findBrand(). */
export function parseLine(original, { moved = false, ...brands } = {}) {
  const line = startLine(original)
  const { text, skipped, result, doubt, skip } = line
  if (/^[^\d,]{1,60}:\s*$/.test(text) || /^for the [^\d,]{1,40}$/i.test(text.trim())) {
    return { ...result, kind: 'section', ingredient: original.trim().replace(/:$/, '') }
  }

  const amount = readAmount(line)
  if (result.quantity === null && !result.unit) {
    const last = !moved && amountLast(original, brands)
    if (last) return last
    if (unplaced.test(text)) doubt('number left over')
  }
  let at = skip(amount.at, /^\s+or (?:more|less|so)\b/i)
  const loosened = skipped.map(({ from, to }) => original.slice(from, to))
  if (loosened.some((said) => loose.test(said))) doubt('inexact measure')

  if (result.quantity !== null) at = readSize(line, at)
  const food = readFood(line, at, amount.first)
  readBrand(line, brands)
  readOwnWeight(line, food.end)
  findDoubts(line, food.at, food.end)
  dropImpossible(line)
  result.marks.sort((a, b) => a.start - b.start)
  return result
}
