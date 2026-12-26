// Purpose: finds the brand in an ingredient line, such as "King Arthur" in "2 cups
// King Arthur flour".
//
// A list of brands would never be complete, and no library has one. So a brand is
// a name with a capital letter that is not on the lists below. The user corrects
// a wrong guess once, and the app remembers.
//
// Rules and pitfalls:
// - Most capitals are NOT brands: places, varieties, cheeses and wines come ten
//   times as often. When in doubt, no brand. The line then prints the same.
// - What is left without the brand must still name a food. So "Campari" and
//   "Tabasco sauce" are ingredients, not brands of one.
// - Tried on 43,000 lines from the New York Times that the lists were not made
//   from: about 4 in 5 guesses were brands. The misses are now on the lists.
import table from './weights.json' with { type: 'json' }

const list = (text) => new Set(text.trim().split(/[\s,]+/))

// A name with one of these words is a kind of food, or where it comes from.
const kinds = list(`
  african alaskan aleppo alsatian american anaheim ancho andouille angus anjou appenzeller arborio arctic argentine armagnac asiago asian atlantic australian austrian aztec
  baltic banyuls barbera barolo bartlett basmati basque bavarian bayonne beaujolais beaumes-de-venise belgian belgium berkshire bermuda bermudan bhutanese bibb bing bolognese bombay bordeaux bosc boston bourbon bourgogne braeburn brazil brazilian brie british brittany brussels bulgarian burgundy burgundian burmese byrd
  cajun calabrian calamata calasparra california californian calvados camembert canadian canary cantal cape caribbean carnaroli carolina castelvetrano catalan cavendish cayenne cerignola ceylon chablis champagne chantilly charentes charleston chartreuse cheddar cheshire chianti chicago chilean chinese chioggia chilies christmas cognac colby colorado comice comté comte concord connecticut converted corinthian cornish cornishon cortland cotes cotija côtes creole crenshaw croatian cuban cubanelle cumberland curacao curaçao
  danish darjeeling delicious delicata demerara devon devonshire dijon dover dungeness dusseldorf dutch dutched
  earl easter eastern east edam egyptian emmental emmentaler emmenthal emmenthaler empire english espelette ethiopian europe european
  filipino finnish flemish florentine florida fontina france french fresno fuji fuyu
  gaeta gala galician gascony georgia georgian german germany gewurztraminer gewürztraminer gorgonzola gouda grana granny greek grenoble grey gruyere gruyère gruyére guajillo guatemalan guerande guinea gulf
  haas hachiya haitian halloween hass hatch hawaii hawaiian herbes herzegovinian hidalgo himalayan hispanic hokkaido honeycrisp hubbard hudson hunan hungarian
  iberian iberico ibérico icelandic idaho idared indian indiana indonesian iranian iraqi ireland irish israeli italian italianate italy
  jamaican jamaica japan japanese japonica jarlsberg jasmine java jerez jersey jerusalem jewish jonathan jonathans jonagold jordan jordanian july
  kabocha kaffir kalamata kansas kashmiri kennebec kentucky kerala key keys kirby kirsch kobe kona korean kosher kurobuta kumamoto
  lacinato lambrusco lancashire languedoc latin latino lebanese le leicester levantine lima limburger liguria ligurian lombardy london louisiana louisianan luberon lyon lyonnaise lyonnais
  macedonian macintosh macoun madagascar madeira madras maine majorcan malabar malaysian maldivian malpeque manchego manchurian mandarin manila manzanilla marcona marsala maryland massachusetts maui mcintosh meaux mediterranean medjool melba mennonite merlot mexican mexico mexicana meyer michigan middle midwestern milanese minnesota minneola mission mississippi modena mongolian monterey montasio montrachet montmorency moroccan moscato mozzarella muenster munster muscat muscatel muscovado muscovy mutsu
  nantucket napa napoleon naples navel neapolitan neufchatel neufchâtel new newfoundland newtown nice nicoise niçoise nigerian nordic norman normandy north northern norwegian nova
  oaxaca oaxacan ohio okinawan olympia ontario oregon oriental orleans osaka ossau-iraty
  pacific padano pakistani palestinian panama panamanian paris parisian parma parmesan parmigiana parmigiano parmigiano-reggiano pasilla passover pecorino pekin peking pennsylvania periwinkle persian peru peruvian philippine picholine piedmont piemontese pinot pink pippin poblano poire polish polynesian port porterhouse portobello portuguese prague provence provençal provencal prussian puerto pullman punjabi puy
  québec quebec queen
  rhine rhone rhône rican rico riesling rioja roma roman romanesco romanian romano rome roquefort russet russets russian
  sachertorte saigon san sancerre santa sardinian sauternes sauvignon savoy scandinavian scotch scotland scottish scoville seckel seville sharon shaoxing shao-hsing shao shaohsing sherry siamese siberian sichuan sicilian sicily singapore slavic slovenian smithfield smyrna sonoma south southern southwestern soviet spain spanish sri stilton strasbourg swedish swiss syrah syrian szechuan szechwan
  tahitian taiwan taiwanese taleggio tarbais tasmanian tellicherry tennessee texan texas texmati thai thailand thanksgiving thompson tibetan tokyo toscano toulouse trappist treviso trinidad triple tunisian turban turkish turkey tuscan tuscany
  ukrainian umbrian urfa utah
  valencia valentine venetian venezuelan vermont victoria vidalia vienna viennese vietnamese vietnam virginia
  walla washington wehani welsh west western westphalian wisconsin winesap worcestershire
  yemeni york yorkshire yucatan yucatecan yukon yugoslavian yunnan
  zinfandel zante
  apache bbq bean black-and-white bloody bundt bosco brut caesar chantenay chenin chardonnay cabernet malbec prosecco cava lillet amontillado fino oloroso johnnycake john dory finn finns finnish spy golds bliss gold juan
  island zealand scotia zealander lankan florence surinam arab holland southeast southwest afghan hong kong rhode maya peruano kenyan indies hebridean orkney
  zebra belon boucheron cara bomba sungold carnarolli carnarolis nioise shaker d'anjou brachetto gloucester st.-émilion kaiser chaource cherokee osetra ossetra sevruga beluga greening forest mejdoul deglet noor pastis alphonso romaine maroilles vialone jurancon jurançon nyons brandywine cahors flame bresse goji tomatillo blanc blanco calrose fiji littleneck cherrystone amarone barbaresco verdicchio vernaccia chinkiang zhenjiang adirondack keuka iroquois forbidden vasterbotten västerbotten reggianito sardo stayman cortlands braeburns castelvetranos castelfranco castlelfranco tardivo lapsang assam oolong longjing matcha brie-style bouillabaisse nora arbol árbol cascabel chipotle ssamjang gochujang doenjang djion vadouvan peppadew schisandra landaff fundador reserva belgique
  ecuadorean ecuadorian genoa india calimyrna barbados macon mâcon china jack-be-little garfagnana chimayo beaume friulian friuli milano cretan crete forelle cassia kadota shanghai parmasan amarillo malaga malpeques hollands peconic tientsin tianjin sichuanese martinique frascati saison tristar blenheims clementine px v.s.o.p v.s sencha taggiasca arabic uzbeki puya tom italia palo vinho cojita copper neck snap heirloom maraschino pineau jalepeno verde
  jeera dal urad chana masala garam nam pla dashi kombu mirin miso nori panko sriracha tamari udon soba
`)

// Words that prove nothing by themselves, but may be in a brand: "Red Boat".
const plainWords = list(`
  a about additional all an and approximately as at b bay best big bottle bottled box brand can canned cans cooked cookie cookies crumbs crushed cup cups cut dash double dressing dried each egg eggs english extra farm fine finely firm for freshly from fresh garnish go good grade grated ground half hard herbs high homemade hot i ice if in instructions italic juice jumbo kernels large leaves light liqueur low medium mini minced mix natural no no. note o.k. ok of old on onion onions optional or organic oz ozs peel peeled pinch pinches plain plus pound pounds prepared pure quality quick raw real recipe regular roasted rock roughly sauce see seedless seeds semi-sweet servings shredded simple sliced small smoked soft soup step stock store-bought super syrup tablespoon tablespoons tbs tbsp teaspoon teaspoons tsp tspn the thick thin thinly to toasted topping top unbleached unsalted use variety very vegetable warm washed whole wide wild with young zest zested
  shaved striped crusty herb combine leftover whole-wheat oven-baked citrus carrots shank this you enough di la no.2 sec focaccia little ruby way life should be
  great whipped remove splash phase handful frenched halved scant stir pate brisee tarte tatin crust pastry dough filling polenta glaze pickles rack v-rack n2o basic easy tender simmered bread-and-butter grapefruit salmon tuna cod crab lobster scallops spaghetti pasta tart gem maple balsamic cumin paprika oregano basil parsley cilantro sesame peanut almond almonds walnut walnuts pecan pecans turmeric nutmeg cardamom coriander allspice cloves saffron cayenne chili-garlic mayonnaise ketchup beef broth stock tofu
  msg bpa gmo usda ap a.p. xxx vsop vs xo lb lbs t c f g ml kg ap w approx n.b nb us u.s usa d.o.c d.o.p dop doc aop igp
  baby bell blue brown cherry cherries chicken chile chili chilies chiles chips chocolate cinnamon club coarse cocktail coconut coffee cold corn cream crystallized dark day delight diet dish dry duck fish flake flaked flour garlic ginger gluten-free green greens ham honey horn hungry jalapeño jalapeno kernel lamb lean leaf lemon lettuce lime long meat melted mustard new noodle noodles nut nuts oat oats oil olive orange oyster oysters pepper peppers pie plum pork potato potatoes red rice rose round russet sage salt sea seasoning semisweet serrano short shrimp silken silver sliver sour spice spices spring star steak stick sticks sugar summer sun sweet swordfish table tea thyme toast tomato tomatoes triple truffle turkey unsweetened vanilla veal vinegar water wheat white wine winter wax yellow
`)
const tableWords = new Set(table.filter((e) => !/^(?:diamond|morton)/.test(e.names[0])).flatMap((e) => [...e.names, ...(e.prep ?? [])].flatMap((name) => name.split(' '))))

const kindEnding = /-(?:style|type|process|processed|like|cut|grown|cured|fed|raised|in|on|dry|free|size|sized|inch|bone)$/
const letters = (word) => word.toLowerCase().replace(/[’`]/g, "'").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.]+$/gu, '').replace(/\.$/, '')
const isKind = (word) => {
  const w = letters(word)
  return kinds.has(w) || kinds.has(w.split('-')[0]) || kindEnding.test(w)
}
const isPlain = (word) => {
  const w = letters(word)
  return w.length < 2 || plainWords.has(w) || tableWords.has(w) || tableWords.has(w.replace(/e?s$/, ''))
}

// "Smith & Cross", "Old Overholt", "Fever-Tree", "Maker's Mark".
const capital = String.raw`\p{Lu}[\p{L}\p{N}'’.-]*`
const run = new RegExp(`(?<![\\p{L}\\p{N}'’-])${capital}(?: (?:& |e |de |di )?${capital})*(?![\\p{L}\\p{N}])`, 'gu')
// Too little to be the food by itself: "Tabasco sauce".
const nothing = /^(?:the|a|of|brand|brands|sauce|sauces|liqueur|liquor|liqueurs|seasoning|seasonings|mix|syrup|powder|product|style|type|style|cereal|cookies?|crackers?|candy|candies|bars?|chips|cubes?|spread|pieces|wafers?|leaves|\W)*$/i

// How much of a name can be a brand: its length, or undefined.
function brandIn(name) {
  const words = [...name.matchAll(/\S+/g)]
  // "Tanqueray London Dry gin" is Tanqueray, but "San Marzano" is all a place.
  const kind = words.findIndex(([word]) => isKind(word))
  const own = kind < 0 ? words : words.slice(0, kind)
  while (own.at(-1)?.[0] === '&') own.pop()
  if (!own.some(([word]) => word !== '&' && !isPlain(word))) return undefined
  return own.at(-1).index + own.at(-1)[0].length
}

/** The guessed brand in a food's name: { start, end } or null. */
function guessBrand(text, isStart) {
  // Of two foods, we cannot say which one the brand is for.
  if (/\bor\b|[<>]/i.test(text)) return null
  for (const m of text.matchAll(run)) {
    // A line starts with a capital anyway: "Kosher salt".
    if (isStart && m.index === 0 && !/ /.test(m[0])) continue
    const length = brandIn(m[0].replace(/\.$/, ''))
    if (!length) continue
    const [start, end] = [m.index, m.index + length]
    const rest = `${text.slice(0, start)} ${text.slice(end)}`
    if (!/(?<![\p{L}’'-])\p{Ll}{3,}/u.test(rest) || nothing.test(rest.trim())) continue
    return { start, end }
  }
  return null
}

/**
 * The guessed brand in what follows a food: "(Tanqueray)", ", preferably
 * Plymouth". Only a name that stands alone there counts.
 */
function guessBrandAfter(text) {
  const m = text.match(/^\s*[(,;]\s*(?:(?:preferably|ideally|such as|like|i use|we use|e\.g\.,?)\s+)?/iu)
  if (!m) return null
  const name = text.slice(m[0].length).match(new RegExp(`^${capital}(?: (?:& |e |de |di )?${capital})*(?=\\s*(?:[),;]|$|brand\\b|or\\b))`, 'u'))?.[0].replace(/\.$/, '')
  return name && brandIn(name) === name.length ? { start: m[0].length, end: m[0].length + name.length } : null
}

/**
 * Where the brand is in a line: { start, end } or null. The food's name is at
 * `from` to `to`.
 * @param {object} known brands the user pointed out: { Maldon: true, Kadota: false }
 * @param {string} [brand] the brand a saved line has, or '' for none. No guessing.
 */
export function findBrand(line, from, to, { known = {}, brand } = {}) {
  const at = (name, start = from) => {
    const i = line.indexOf(name, start)
    if (i < 0) return null
    const alone = !/[\p{L}\p{N}]/u.test((line[i - 1] ?? ' ') + (line[i + name.length] ?? ' '))
    return alone ? { start: i, end: i + name.length } : at(name, i + 1)
  }
  if (brand !== undefined) return brand ? at(brand) : null
  const told = Object.keys(known).filter((name) => known[name]).sort((a, b) => b.length - a.length)
  for (const name of told) {
    const found = at(name)
    // It must leave a food: "Maldon", by itself, is one.
    if (found && !nothing.test(line.slice(from, Math.min(found.start, to)) + line.slice(Math.min(found.end, to), to))) return found
  }
  const shift = (found, by) => found && { start: found.start + by, end: found.end + by }
  const guess = shift(guessBrand(line.slice(from, to), !/[\p{L}\p{N}]/u.test(line.slice(0, from))), from) ?? shift(guessBrandAfter(line.slice(to)), to)
  return guess && Object.hasOwn(known, line.slice(guess.start, guess.end)) ? null : guess
}
