// Purpose: checks what is said about the oven, pans and time for a bigger or
// smaller batch, and above all when no number may be named.
import { expect, test } from 'vitest'
import { bookPages } from '../src/book/pages.js'
import { bakingFor } from '../src/engine/baking.js'
import { sampleBook } from './data/sample-book.js'

const stepsOf = (text) => text.split('\n').map((text, i) => ({ id: `s${i + 1}`, text }))
const say = (text, batch = 2, ingredients = []) => bakingFor({ steps: stepsOf(text), ingredients }, batch)
const row = (box, name) => box.rows.find(([is]) => is === name)?.[1]
const numbers = (text, batch) => {
  const box = say(text, batch)
  return box?.rows && [row(box, 'Oven').split(',')[0], row(box, 'Time').match(/checking (?:at )?(.*?)(?:\.|, a little)/)[1]]
}
const asWritten = ['As in the steps', 'the time in the steps']

test('a bigger batch keeps the oven, and says how many pans and when to check', () => {
  const box = say('Preheat the oven to 350.\nMix.\nBake for 55 to 65 minutes.\nCool in the pan for 10 minutes.')
  expect(box).toMatchObject({ on: 's3', title: 'Baking this bigger batch' })
  expect(box.rows).toEqual([
    ['Oven', '350°F, the same as for one batch.'],
    ['Pans', 'Twice as many, each as full as before.'],
    ['Time', 'Start checking at 55 min. A fuller oven can take a few minutes longer.'],
    [
      'One pan',
      'If it all goes in one deeper pan, set the oven about 25°F (15°C) lower and bake longer. Go by the center, not by the clock.',
    ],
  ])
})

test.each([
  [3, '3 times as many, each as full as before.'],
  [1.5, 'Bigger or more, each filled as deep as before.'],
  [0.5, 'Smaller or fewer, each filled as deep as before.'],
])('pans for %s times the recipe', (batch, pans) => expect(row(say('Bake at 350 for 40 minutes.', batch), 'Pans')).toBe(pans))

test('a smaller batch is checked a fifth sooner, and has no deeper pan', () => {
  const box = say('Bake at 350 for 40 minutes.', 0.5)
  expect(row(box, 'Time')).toBe('Start checking at 32 min, a little early. Less food can be done sooner.')
  expect(row(box, 'One pan')).toBeUndefined()
})

test.each([
  ['Bake at 350 for 1 - 1 1/2 hours.', ['350°F', '1 h']],
  ['Bake at 325°F for 1½ hours.', ['325°F', '1 h 30 min']],
  ['Bake at 180°C for 25 min.', ['180°C', '25 min']],
  ['Bake at 350°F (180°C) for 25 min.', ['350°F', '25 min']],
  ['Bake at 325-350°F for 25 min.', ['325–350°F', '25 min']],
  ['Preheat oven to 400.\nRoast until soft (about 45 minutes).', ['400°F', '45 min']],
  ['Chill the dough 30 minutes before baking.\nBake at 375 for 10 minutes.', ['375°F', '10 min']],
  ['Add 1 tsp baking soda and beat 2 minutes.\nBake at 375 for 12 minutes, turning the sheet halfway.', ['375°F', '12 min']],
  ['Heat oven to 350. Bake until the center reads 195°F, 30 to 40 minutes.', ['350°F', '30 min']],
  ['Bake at 350 for one hour and 30 minutes.', ['350°F', '1 h 30 min']],
  ['Bake at 350 1 hr. 30 min.', ['350°F', '1 h 30 min']],
  ['Bake at 350 for 1 1⁄2 hours.', ['350°F', '1 h 30 min']],
  ['Bake at 350 for about an hour.', ['350°F', '1 h']],
  ['Bake at 350 for 45 min to 1 hour.', ['350°F', '45 min']],
  [
    'Preheat the oven to 350°.\nBake for 35 minutes.\nRemove from the oven when golden brown and the center registers 210°.\nCool 10 minutes.',
    ['350°F', '35 min'],
  ],
])('reads %s', (text, result) => expect(numbers(text)).toEqual(result))

test.each([
  ['Bake at 375 for 10 minutes, then lower to 325 and bake 30 minutes more.', asWritten],
  ['Preheat oven to 425.\nBake for 15 minutes.\nReduce oven to 350 and bake 35 minutes more.', asWritten],
  ['Preheat oven to 350.\nBake covered for 30 minutes.\nUncover and bake until golden.', ['350°F', asWritten[1]]],
  ['Roast at 325 for 20 minutes per pound.', ['325°F', asWritten[1]]],
  ['Bake at 400 for 10 minutes on each side.', ['400°F', asWritten[1]]],
  ['Bake at 350 for 30 minutes.\nTurn off the oven and leave for 1 hour.', ['350°F', asWritten[1]]],
  ['Bake at 350 until done.', ['350°F', asWritten[1]]],
  ['Chill 30 minutes before baking at 350.', ['350°F', asWritten[1]]],
  ['Bake in a moderate oven.', asWritten],
  // Found by a separate review
  ['Bake at 350 for 1 and 1/2 hours.', ['350°F', asWritten[1]]],
  ['Bake at 350 for 2 and a half hours.', ['350°F', asWritten[1]]],
  ['Bake at 350 for 30, 35 minutes.', ['350°F', asWritten[1]]],
  ['Bake at 375 for 25 min.\nDrop it to 325°F.', asWritten],
  ['Preheat oven to 450.\nBake 10 min.\nKnock it down to 350 for 40 min.', asWritten],
  ['Bake at 350 for 30 min (325 for glass pans).', asWritten],
  ['Bake ham at 325 for 18 min. per pound.', ['325°F', asWritten[1]]],
  ['Roast at 325 20 min/lb.', ['325°F', asWritten[1]]],
  ['Bake fish at 400 for 10 min per inch.', ['400°F', asWritten[1]]],
  ['Bake at 350 for 30 minutes.\nFlip chicken and cook 20 minutes.', ['350°F', asWritten[1]]],
  ['Bake at 350 for 40 min. Add cheese. Pop back in for 5 min.', ['350°F', asWritten[1]]],
  ['Bake lasagna at 350 for 45 min.\nPull foil and brown 15 min.', ['350°F', asWritten[1]]],
  ['Bake 35 min at 350. Put under the broiler until bubbly.', ['350°F', asWritten[1]]],
  ['Bake 30 min at 350, put sauce on, continue till done.', ['350°F', asWritten[1]]],
  ['Rub roast with salt, chill 8 hours.\nCook in 325 oven to 135.', ['325°F', asWritten[1]]],
  ['Bake at 350 till golden and chill 2 hours.', ['350°F', asWritten[1]]],
  ['Bake until the center reads 195°F.\nPut in the oven.', asWritten],
])('names no number that is unclear: %s', (text, result) => expect(numbers(text)).toEqual(result))

test('the box goes under the step that bakes', () => {
  expect(say('Preheat oven to 350.\nMix. Put in dish.\nCook 30 min.\nServe with roast.').on).toBe('s3')
  expect(say('Roast at 400 for 40 min.\nRest the roast 10 min.').on).toBe('s1')
})

test('the stove gets one line, and other recipes nothing', () => {
  expect(say('Mix.\nSimmer for 35 minutes.\nServe.')).toMatchObject({ on: 's2', text: expect.stringMatching(/^A fuller pot takes longer/) })
  expect(say('Simmer for 35 minutes.', 0.5).text).toMatch(/^A smaller amount/)
  for (const text of [
    'Mix the chickpeas and tahini.',
    'Stir in 1 tsp baking powder.',
    'Add 1 cup boiling water.',
    'Fry in a dutch oven.',
    'Preheat air fryer to 400. Cook 15 min.',
    'Once the crust is baked, fill and chill 3 hrs.',
    'Add baking soda at 300 degrees.',
    'Bring to a boil. Ladle into jars. Process 10 min in boiling water bath.',
    '',
  ])
    expect(say(text)).toBeNull()
  expect(say('Bake at 350 for 30 minutes.', 1)).toBeNull()
})

test('meat has its safe temperature, but broth is no meat, and cookies have no deeper pan', () => {
  const steps = 'Bake at 375 for 50 minutes.'
  expect(row(say(steps, 2, ['1 1/2 lb chicken thighs']), 'Safe')).toContain('165°F (74°C)')
  expect(row(say(steps, 0.5, ['1 lb ground beef']), 'Safe')).toBeTruthy()
  expect(row(say(steps, 2, ['2 cups chicken stock', '1 cup graham crumbs']), 'Safe')).toBeUndefined()
  expect(row(say('Drop on a baking sheet. Bake at 375 for 10 minutes.'), 'One pan')).toBeUndefined()
})

test('only a printed batch has the box, in the units of the reader', () => {
  const book = sampleBook([{ title: 'Loaf', ingredients: '1 cup flour', steps: 'Bake at 350 for 40 minutes.' }])
  const printed = (options) => bookPages(book, options).chapters[0].recipes[0]
  expect(printed({})).not.toHaveProperty('baking')
  expect(printed({ batch: 1 })).not.toHaveProperty('baking')
  const { baking, steps } = printed({ batch: 2, units: { food: 'both', drink: 'both', oven: 'metric' } })
  expect(baking.on).toBe(steps[0].id)
  expect(baking.rows[0][1]).toContain('175°C')
})
