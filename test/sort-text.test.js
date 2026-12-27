// @vitest-environment jsdom
// Purpose: sorting pasted text and Word files into recipes. All made up.
import JSZip from 'jszip'
import { expect, test } from 'vitest'
import { isOn, linesOf, oddity, regroup, sortText, titleOf, typedOf, withoutNumbers } from '../src/engine/sort-text.js'
import { linesOfHtml, readFile } from '../src/app/word.js'

const sort = (text) => sortText(linesOf(text))
const none = () => false
const short = (recipe) => recipe.lines.map((l) => `${l.kind}: ${l.text}`)

const cornbread = `Skillet cornbread
(Aunt Jo)
Serves 8
Prep: 10 min | Cook time: 20 min
Ingredients
1 cup cornmeal
• 1 t. baking powder
Salt to taste
For the top:
4 tbsp butter, melted
Method
1. Heat the oven to 425. Put the skillet in to warm up.
2. Mix everything and pour it into the hot skillet, then bake it in the middle of the oven until
the edges are brown.
Notes
Good with chili.`

test('one recipe, with labels, times, a source and a broken line', () => {
  const recipes = sort(cornbread)
  expect(recipes).toHaveLength(1)
  expect(short(recipes[0])).toEqual([
    'title: Skillet cornbread',
    'source: Aunt Jo',
    'yield: Serves 8',
    'prepTime: 10 min',
    'cookTime: 20 min',
    'skip: Ingredients',
    'ingredient: 1 cup cornmeal',
    'ingredient: 1 t. baking powder',
    'ingredient: Salt to taste',
    'heading: For the top',
    'ingredient: 4 tbsp butter, melted',
    'skip: Method',
    'step: Heat the oven to 425. Put the skillet in to warm up.',
    'step: Mix everything and pour it into the hot skillet, then bake it in the middle of the oven until the edges are brown.',
    'skip: Notes',
    'note: Good with chili.',
  ])
  expect(typedOf(recipes[0])).toEqual({
    typed: {
      title: 'Skillet cornbread',
      category: '',
      yield: 'Serves 8',
      prepTime: '10 min',
      cookTime: '20 min',
      source: 'Aunt Jo',
      ingredients: '1 cup cornmeal\n1 t. baking powder\nSalt to taste\nFor the top:\n4 tbsp butter, melted',
      steps:
        'Heat the oven to 425. Put the skillet in to warm up.\nMix everything and pour it into the hot skillet, then bake it in the middle of the oven until the edges are brown.',
    },
    notes: ['Good with chili.'],
  })
})

const many = `BREADS

SODA BREAD
4 cups flour
1 tsp salt

Stir it all together. Bake for 40 minutes.

CORN BREAD
1 cup cornmeal
2 eggs

Mix and bake until it is done in the middle.

SOUPS

LEEK SOUP
3 leeks
4 cups stock

Simmer for 25 minutes, then blend.`

test('many recipes in plain text, by looks', () => {
  const recipes = sort(many)
  expect(recipes.map((r) => [r.chapter, titleOf(r)])).toEqual([
    ['BREADS', 'SODA BREAD'],
    ['BREADS', 'CORN BREAD'],
    ['SOUPS', 'LEEK SOUP'],
  ])
  expect(recipes.every((r) => isOn(r, none) && !oddity(r))).toBe(true)
})

test('heading styles decide, and nothing before the first recipe is lost', () => {
  const recipes = sort(
    `Our family book, begun in 1990.\n# Breads\n## Rolls\n### For the dough\n3 cups flour\nKnead.\n## Forgotten\n## Buns\n2 cups flour\n# Cakes\n## Sponge\n### Ingredients\n4 eggs\n### Directions\nBeat well`,
  )
  expect(recipes.map((r) => [r.chapter, titleOf(r), isOn(r, none)])).toEqual([
    ['', '', false],
    ['Breads', 'Rolls', true],
    ['Breads', 'Forgotten', true],
    ['Breads', 'Buns', true],
    ['Cakes', 'Sponge', true],
  ])
  expect(recipes.map((r) => oddity(r))).toEqual(['No title found', '', 'No ingredients found', '', ''])
  expect(short(recipes[4])).toEqual([
    'chapter: Cakes',
    'title: Sponge',
    'skip: Ingredients',
    'ingredient: 4 eggs',
    'skip: Directions',
    'step: Beat well',
  ])
})

test('every word of the text is still there', () => {
  const words = (text) =>
    text
      .replace(/[^\p{L}\d]+/gu, ' ')
      .trim()
      .split(' ')
      .sort()
  for (const text of [cornbread.replace(/^\d\. /gm, '').replace(/Prep: |Cook time: /g, ''), many]) {
    const recipes = sort(text)
    expect(words(recipes.flatMap((r) => r.lines.map((l) => l.text)).join(' '))).toEqual(words(text))
  }
})

test('a second title splits a recipe, and one without a title joins the one above', () => {
  const recipes = sort(many)
  const kind = (r, i, to) => ({ ...r, lines: r.lines.with(i, { ...r.lines[i], kind: to }) })
  expect(regroup([recipes[0], kind(recipes[1], 0, 'step')])).toHaveLength(1)
  expect(regroup([kind(recipes[0], 3, 'title')]).map(titleOf)).toEqual(['SODA BREAD', '1 tsp salt'])
  expect(regroup(recipes)).toEqual(recipes)
})

test('what is worth a look', () => {
  const two = sort(
    'Pumpkin rolls\n1 cup pumpkin\n3 cups flour\nKnead and shape the dough into rolls.\nHoney Butter\n1 cup butter\n2 tbsp honey',
  )
  expect(two.length === 2 || oddity(two[0]) === 'May be two recipes').toBe(true)
  const known = sort(many)
  const have = (title) => title === 'CORN BREAD'
  expect(known.map((r) => isOn(r, have))).toEqual([true, false, true])
  expect(isOn({ ...known[1], on: true }, have)).toBe(true)
  expect(oddity(known[1], (title) => title === 'CORN BREAD')).toBe('You already have one with this name')
})

// Each of these went wrong in a review. All as "kind: text" of each recipe.
const cases = {
  'short recipes with blank lines': [
    'Tomato Soup\n\n6 tomatoes\n1 onion\n\nCook and blend.\n\nLeek Soup\n\n3 leeks\n2 potatoes\n\nCook and blend.',
    [
      ['title: Tomato Soup', 'ingredient: 6 tomatoes', 'ingredient: 1 onion', 'step: Cook and blend.'],
      ['title: Leek Soup', 'ingredient: 3 leeks', 'ingredient: 2 potatoes', 'step: Cook and blend.'],
    ],
  ],
  'a name under the title': [
    'Banana Bread\n\nAunt Sue\n\n3 bananas\n2 cups flour',
    [['title: Banana Bread', 'note: Aunt Sue', 'ingredient: 3 bananas', 'ingredient: 2 cups flour']],
  ],
  'one recipe in parts': [
    '# Lasagna\n## Sauce\n1 lb beef\n## Cheese Layer\n2 cups ricotta\n## Assembly\nLayer it all.',
    [
      [
        'title: Lasagna',
        'heading: Sauce',
        'ingredient: 1 lb beef',
        'heading: Cheese Layer',
        'ingredient: 2 cups ricotta',
        'heading: Assembly',
        'step: Layer it all.',
      ],
    ],
  ],
  'text under a chapter': [
    '# Breads\n## Soda bread\n4 cups flour\n# Desserts\nWe love these.\n## Fudge\n2 cups sugar',
    [
      ['chapter: Breads', 'title: Soda bread', 'ingredient: 4 cups flour'],
      ['chapter: Desserts', 'ingredient: We love these.'],
      ['title: Fudge', 'ingredient: 2 cups sugar'],
    ],
  ],
  'short steps': [
    'Eggs\n2 eggs\nMix and bake.\nBrown sugar',
    [['title: Eggs', 'ingredient: 2 eggs', 'step: Mix and bake.', 'step: Brown sugar']],
  ],
  'a step that starts like a time': [
    'Chicken\n1 chicken\nPreparation: Soak in 2 cups buttermilk overnight, then dredge.\nPrep Time 10 minutes',
    [
      [
        'title: Chicken',
        'ingredient: 1 chicken',
        'step: Preparation: Soak in 2 cups buttermilk overnight, then dredge.',
        'prepTime: 10 minutes',
      ],
    ],
  ],
  'numbered ingredients': [
    'Rice\nIngredients\n1. 2 cups rice\n2. Soy sauce\nMethod\n1. cook the rice',
    [['title: Rice', 'skip: Ingredients', 'ingredient: 2 cups rice', 'ingredient: Soy sauce', 'skip: Method', 'step: cook the rice']],
  ],
  'separate short lines': [
    'Stew\n1 (14 oz) can of diced tomatoes with green chiles, well drained\ngarlic powder\ncumin',
    [
      [
        'title: Stew',
        'ingredient: 1 (14 oz) can of diced tomatoes with green chiles, well drained',
        'ingredient: garlic powder',
        'ingredient: cumin',
      ],
    ],
  ],
  'copied from a website, with its buttons': [
    'Print\n\nBanana Bread\n★★★★★\n4.89 from 1,204 votes\nPin\nCourse: Breakfast\nPrep Time: 10 minutes minutes\nServings: 12 slices\nAuthor: Jane Baker\nCalories: 240kcal\n\nEquipment\nLoaf pan\nIngredients  1x2x3x\nUS Customary – Metric\n□ 2 cups flour\n▢ 3 bananas\n📖 Instructions\nMash and bake.\nNutrition\nCalories: 240kcal | Protein: 4g\nTag us!',
    [
      [
        'title: Banana Bread',
        'skip: Print',
        'skip: ★★★★★',
        'skip: 4.89 from 1,204 votes',
        'skip: Pin',
        'skip: Course: Breakfast',
        'prepTime: 10 minutes',
        'yield: 12 slices',
        'source: Jane Baker',
        'note: Calories: 240kcal',
        'skip: Equipment',
        'note: Loaf pan',
        'skip: Ingredients 1x2x3x',
        'skip: US Customary – Metric',
        'ingredient: 2 cups flour',
        'ingredient: 3 bananas',
        'skip: 📖 Instructions',
        'step: Mash and bake.',
        'skip: Nutrition',
        'skip: Calories: 240kcal | Protein: 4g',
        'note: Tag us!',
      ],
    ],
  ],
  'labels above their values, and numbers above the steps': [
    'Pancakes\n\nPrep Time:\n5 mins\nCook Time:\n15 mins\nTotal Time:\n20 mins\nServings:\n8\nYield:\n8 pancakes\n\nIngredients\n1 egg\n1 cup milk\n\nDirections\nStep 1\nWhisk it all together.\nStep 2\nFry.',
    [
      [
        'title: Pancakes',
        'prepTime: 5 mins',
        'cookTime: 15 mins',
        'note: Total Time: 20 mins',
        'yield: Serves 8',
        'yield: 8 pancakes',
        'skip: Ingredients',
        'ingredient: 1 egg',
        'ingredient: 1 cup milk',
        'skip: Directions',
        'skip: Step 1',
        'step: Whisk it all together.',
        'skip: Step 2',
        'step: Fry.',
      ],
    ],
  ],
  'a label above an amount that is not its value': [
    'Brownies\nYield:\n1 1/2 cups butter\n2 cups sugar\nMix.',
    [['title: Brownies', 'heading: Yield', 'ingredient: 1 1/2 cups butter', 'ingredient: 2 cups sugar', 'step: Mix.']],
  ],
  'nutrition and equipment without a label for the ingredients': [
    'Oat Bars\n\nNutrition\n150 calories each\nSugar: 4g\n\nEquipment:\na square pan\n\n2 cups oats\n1 cup honey\n\nMix the oats and honey.\nNutrition\n10g\nFat\nFreezes well for up to 3 months.\nFor the sauce:\n1 cup cream\nIron the wrinkles out.',
    [
      [
        'title: Oat Bars',
        'skip: Nutrition',
        'skip: 150 calories each',
        'skip: Sugar: 4g',
        'skip: Equipment:',
        'note: a square pan',
        'ingredient: 2 cups oats',
        'ingredient: 1 cup honey',
        'step: Mix the oats and honey.',
        'skip: Nutrition',
        'skip: 10g',
        'skip: Fat',
        'note: Freezes well for up to 3 months.',
        'heading: For the sauce',
        'ingredient: 1 cup cream',
        'step: Iron the wrinkles out.',
      ],
    ],
  ],
  'labels with nothing after them': [
    'Sauce\nServes:\n8 slices bacon\nCook time:\n1 cup heavy cream\n1 pound ham\nServings: 4 to 6',
    [
      [
        'title: Sauce',
        'heading: Serves',
        'ingredient: 8 slices bacon',
        'heading: Cook time',
        'ingredient: 1 cup heavy cream',
        'ingredient: 1 pound ham',
        'yield: Serves 4 to 6',
      ],
    ],
  ],
  'a short step with a number': [
    'Eggs\n2 eggs\nMethod\n1. Mix.\n2. Fry.\n3. Eat!',
    [['title: Eggs', 'ingredient: 2 eggs', 'skip: Method', 'step: Mix.', 'step: Fry.', 'step: Eat!']],
  ],
}
for (const [name, [text, wanted]] of Object.entries(cases)) test(`sorting: ${name}`, () => expect(sort(text).map(short)).toEqual(wanted))

test('a chapter counts for the recipes below it, also when set by hand', () => {
  const [a, b] = sort('Tomato Soup\n\n6 tomatoes\n1 onion\n\nCook and blend.\nDesserts\n\nPlum Pie\n\n3 plums\n2 cups flour\n\nBake it.')
  const lines = a.lines.map((l) => (l.text === 'Desserts' ? { ...l, kind: 'chapter' } : l))
  expect(
    regroup([{ ...a, lines }, b].filter(Boolean))
      .filter(titleOf)
      .map((r) => [r.chapter, titleOf(r)]),
  ).toEqual([
    ['', 'Tomato Soup'],
    ['Desserts', 'Plum Pie'],
  ])
  expect(typedOf({ chapter: 'Cocktails', lines: [] }).typed.kind).toBe('drink')
})

test('a long text that is no recipe is sorted quickly', () => {
  const start = performance.now()
  sort('It was a dark night and nobody had cooked anything yet, so we waited.\n'.repeat(20000))
  expect(performance.now() - start).toBeLessThan(5000)
})

test('tables and footnotes of a Word file', () => {
  const texts = (html) => linesOfHtml(html).map((l) => l.text)
  const row = (...cells) =>
    `<tr>${cells
      .map(
        (c) =>
          `<td>${c
            .split('/')
            .map((p) => `<p>${p}</p>`)
            .join('')}</td>`,
      )
      .join('')}</tr>`
  expect(texts(`<table>${row('2 cups', 'flour')}${row('1', 'egg')}</table>`)).toEqual(['2 cups flour', '1 egg'])
  expect(texts(`<table>${row('Ingredients', 'Method')}${row('1 egg/2 cups flour', 'Mix./Bake.')}</table>`)).toEqual([
    'Ingredients',
    '1 egg',
    '2 cups flour',
    'Method',
    'Mix.',
    'Bake.',
  ])
  expect(
    texts(
      '<p>2 cups flour<sup><a href="#footnote-1">[1]</a></sup></p><p>Bake.</p><ol><li id="footnote-1"><p>Sifted. <a href="#ref">↑</a></p></li></ol>',
    ),
  ).toEqual(['2 cups flour', 'Note: Sifted.', 'Bake.'])
})

test('ingredients in the tables of a Word file', () => {
  const table = (...rows) =>
    linesOfHtml(`<table>${rows.map((row) => `<tr>${row.map((cell) => `<td><p>${cell}</p></td>`).join('')}</tr>`).join('')}</table>`).map(
      (line) => line.text,
    )
  expect(table(['2', 'cups', 'flour'], ['1', '14 oz can', 'beans'])).toEqual(['2 cups flour', '1 14 oz can beans'])
  expect(table(['Flour', '2 3/4 cups'], ['Eggs', '2'])).toEqual(['2 3/4 cups Flour', '2 Eggs'])
  expect(table(['1 cup rice', '2 carrots'], ['1 lb beef', ''])).toEqual(['1 cup rice', '2 carrots', '1 lb beef'])
  expect(table(['1 cup', '2% milk'], ['1 pkg', '7-minute frosting'])).toEqual(['1 cup 2% milk', '1 pkg 7-minute frosting'])
  expect(table(['Plum Pie', '14'], ['Pan', '9 x 13'], ['Pie', '2 cups flour'])).toEqual([
    'Plum Pie',
    '14',
    'Pan',
    '9 x 13',
    'Pie',
    '2 cups flour',
  ])
  expect(table(['Prep time', '10 min'], ['Serves:', '6'], ['Oven', '350°F'])).toEqual(['Prep time: 10 min', 'Serves: 6', 'Oven', '350°F'])
})

test('the lines of a Word file', () => {
  const html =
    '<h1>Breads</h1><p><a href="#x">Contents 3</a></p><h2>Soda<br />bread</h2><p>4 cups flour<br />1 tsp salt</p><p></p><ol><li>Mix.<ul><li>gently</li></ul></li></ol><table><tr><td><p>1 cup\tmilk</p></td></tr></table>'
  expect(linesOfHtml(html)).toEqual([
    { text: 'Breads', level: 1, list: '', gap: false },
    { text: 'Soda bread', level: 2, list: '', gap: false },
    { text: '4 cups flour', level: 0, list: '', gap: false },
    { text: '1 tsp salt', level: 0, list: '', gap: false },
    { text: 'Mix.', level: 0, list: 'ol', gap: true },
    { text: 'gently', level: 0, list: 'ul', gap: false },
    { text: '1 cup milk', level: 0, list: '', gap: false },
  ])
})

const file = (content) => ({
  arrayBuffer: async () => Uint8Array.from(typeof content === 'string' ? new TextEncoder().encode(content) : content).buffer,
})
test('a real Word file, plain text, and files that cannot be read', async () => {
  const zip = new JSZip()
  const p = (text, style) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r><w:t>${text}</w:t></w:r></w:p>`
  zip.file(
    '[Content_Types].xml',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  )
  zip.file(
    '_rels/.rels',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  )
  zip.file(
    'word/styles.xml',
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style></w:styles>',
  )
  zip.file(
    'word/_rels/document.xml.rels',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
  )
  zip.file(
    'word/document.xml',
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${p('Buns', 'Heading1')}${p('2 cups flour')}</w:body></w:document>`,
  )
  const word = await readFile(file(await zip.generateAsync({ type: 'uint8array' })))
  expect(word.map((l) => [l.level, l.text])).toEqual([
    [1, 'Buns'],
    [0, '2 cups flour'],
  ])
  expect(await readFile(file('Buns\n2 cups flour'))).toHaveLength(2)
  await expect(readFile(file('PK\x03\x04 nonsense'))).rejects.toThrow('could not be read')
  await expect(readFile(file('{\\rtf1 hello}'))).rejects.toThrow('older kind of file')
  expect((await readFile(file(Uint8Array.of(67, 114, 232, 109, 101)))).map((l) => l.text)).toEqual(['Crème'])
  await expect(readFile(file('%PDF-1.7'))).rejects.toThrow('cannot be opened')
})

test('"1 pound" is an amount, not the first step', () => {
  const kinds = (lines) =>
    sortText(lines.map((text) => ({ text, level: 0, list: '', gap: false })))[0].lines.map(({ kind, text }) => `${kind}: ${text}`)
  expect(
    kinds(['Soup', '1 cup rice', '1 pound chicken thighs', '1 cube butter', '1 Pound the chicken flat.', '2 Stir in the rice.']),
  ).toEqual([
    'title: Soup',
    'ingredient: 1 cup rice',
    'ingredient: 1 pound chicken thighs',
    'ingredient: 1 cube butter',
    'step: Pound the chicken flat.',
    'step: Stir in the rice.',
  ])
})

test.each([
  '1 Cream butter and sugar until fluffy.',
  '2 Line a baking sheet with paper.',
  '3 Roll out the dough.',
  '4 Chill for 2 hours.',
  '5 Brown meat in a skillet.',
  '2 Slice onions.',
])('still the number of a step: %s', (text) => {
  const lines = ['Soup', '1 cup rice', '2 eggs', text].map((one) => ({ text: one, level: 0, list: '', gap: false }))
  expect(sortText(lines)[0].lines.at(-1)).toMatchObject({ kind: 'step', text: text.slice(2) })
})

test('a recipe brought in later takes no chapter from those above, and does not join them', () => {
  const line = (kind, text) => ({ kind, text })
  const old = { lines: [line('chapter', 'BREADS'), line('title', 'Buns'), line('ingredient', '1 cup flour')] }
  const later = { apart: true, lines: [line('ingredient', '2 carrots')] }
  const next = { lines: [line('title', 'Pie'), line('ingredient', '3 plums')] }
  expect(regroup([old, later, next]).map((r) => [r.chapter, titleOf(r)])).toEqual([
    ['BREADS', 'Buns'],
    ['', ''],
    ['', 'Pie'],
  ])
  expect(regroup(regroup([old, later, next]))).toEqual(regroup([old, later, next]))
})

test('numbers and bullets in front of typed lines go, but amounts and lone numbers stay', () => {
  expect(withoutNumbers('1. Mix.\n2) Bake.\nStep 3: Cool.')).toBe('Mix.\nBake.\nCool.')
  expect(withoutNumbers('Dough:\n1. Mix.\n2. Rest.\nFilling:\n1. Chop.')).toBe('Dough:\nMix.\nRest.\nFilling:\nChop.')
  expect(withoutNumbers('• 1 cup flour\n- 2 eggs\n * 1.5 cups milk\n*optional')).toBe('1 cup flour\n2 eggs\n1.5 cups milk\n*optional')
  expect(withoutNumbers('1. 1 cup milk\n2. 2 eggs')).toBe('1 cup milk\n2 eggs')
  for (const kept of ['2) Bake.', '1 15 oz can beans\n2 eggs', '1. Mix.\n5. Bake.', 'Step 1 of the dough goes first.'])
    expect(withoutNumbers(kept)).toBe(kept)
})
