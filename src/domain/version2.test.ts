import { expect, test } from 'vitest'
import { parseLibrary } from './libraryFile'

const WEEK = '2026-12-28'
const item = (key: string, more: object = {}, planned: object = {}) =>
  ({ id: `${WEEK}:${key}`, name: key, checked: false, createdAt: 1, ...more, planned: { week: WEEK, key, amounts: [{ amount: 3, unit: '' }], recipes: ['Chili'], ...planned } })

const OLD = {
  format: 'meal-planner-library', version: 2,
  ingredients: [{ id: 'onions', name: 'Onions', aliases: [], section: 'produce', isStaple: false }],
  recipes: [
    { id: 'chili', name: 'Chili', servings: 4, steps: [], link: '', notes: '', ingredients: [{ text: '2 small onions', ingredientId: 'onions', amount: { quantity: 2 }, preparation: 'small', substitutions: [] }] },
    { id: 'pie', collectionId: 'book', name: 'Pie', servings: 6, steps: [], link: '', notes: '', tags: ['sweet'], ingredients: [] },
  ],
  images: { chili: 'data:image/webp;base64,AA==' },
  collections: [{ id: 'book', name: 'Book' }],
  plans: [{ id: 'p', name: 'Plan', overview: '', meals: [{ day: 0, slot: 'dinner', recipeId: 'chili' }, { day: 1, slot: 'other', recipeId: 'pie', servings: 2 }, { day: 1, slot: 'lunch', title: 'soup' }] }],
  weeks: [{
    start: WEEK,
    meals: [
      { id: `${WEEK}:dinner`, date: WEEK, slot: 'dinner', title: 'Chili', recipeId: 'chili', servings: 8 },
      { id: 'x', date: WEEK, slot: 'other', order: 2, title: 'Gone', recipeId: 'gone', servings: 1 },
      { id: `${WEEK}:lunch`, date: WEEK, slot: 'lunch', title: 'leftovers' },
    ],
    items: [
      item('onions'),
      item('garlic', { checked: true }, { amounts: [{ amount: 32, unit: 'oz', equivalents: [{ amount: 4, unit: '' }] }] }),
      item('beef', {}, { bought: [{ amount: 1, unit: 'oz' }] }),
      item('typed:3 Zorbs', { checked: true }, { removed: true }),
      item('missing:gone', { checked: true }),
    ],
  }],
  typedItems: [{ id: 't', name: 'Milk', checked: true, createdAt: 5 }],
  staples: [{ key: 'typed:zorb', staple: true }],
  sections: [{ key: 'typed:zorb', section: 'frozen' }, { key: 'typed:soap', section: 'other' }],
}

test('a file of version 2 becomes one of version 3', () => {
  const library = parseLibrary(JSON.stringify(OLD))
  expect(library.version).toBe(3)
  expect(library.collections).toEqual([{ id: 'saved', name: 'Saved' }, { id: 'book', name: 'Book' }])
  expect(library.recipes).toMatchObject([
    { collectionId: 'saved', tags: [], ingredients: [{ preparation: 'small', shop: { notes: ['small'] } }] },
    { collectionId: 'book', tags: ['Sweet'] },
  ])
  expect(library.plans).toEqual([{
    id: 'p', collectionId: 'saved', name: 'Plan', overview: '',
    meals: [
      // The file does not say for how many.
      { kind: 'recipe', recipeId: 'chili', name: 'Chili', day: 0, slot: 'dinner' },
      { kind: 'recipe', recipeId: 'pie', name: 'Pie', servings: 2, day: 1, slot: 'other' },
      { kind: 'text', title: 'soup', day: 1, slot: 'lunch' },
    ],
  }])
  expect(library.typedItems).toEqual([{ id: 't', text: 'Milk', checked: true, createdAt: 5 }])
  expect(library.choices).toEqual([{ key: 'typed:zorb', isStaple: true, section: 'frozen' }, { key: 'typed:soap', section: 'other' }])
  expect(library.images).toEqual(OLD.images)
})

test('weeks keep their meals and what was bought, and open items go', () => {
  const [week] = parseLibrary(JSON.stringify(OLD)).weeks!
  expect(week!.meals).toEqual([
    { id: expect.not.stringContaining(WEEK), date: WEEK, slot: 'dinner', kind: 'recipe', recipeId: 'chili', name: 'Chili', servings: 8 },
    { id: 'x', date: WEEK, slot: 'other', order: 2, kind: 'recipe', recipeId: 'gone', name: 'Gone', servings: 1 },
    { id: expect.not.stringContaining(WEEK), date: WEEK, slot: 'lunch', kind: 'text', title: 'leftovers' },
  ])
  expect(week!.purchases).toEqual([
    { key: { kind: 'ingredient', id: 'garlic' }, bought: [{ amount: 32, unit: 'oz' }] },
    // Not ticked now, but the tick comes back when less is needed.
    { key: { kind: 'ingredient', id: 'beef' }, bought: [{ amount: 1, unit: 'oz' }] },
    { key: { kind: 'typed', text: '3 zorbs' }, bought: [{ amount: 3, unit: '' }], removed: true },
    { key: { kind: 'missing', recipeId: 'gone' }, bought: [{ amount: 3, unit: '' }] },
  ])
})

test('refuses a broken file of version 2', () => {
  for (const change of [{ recipes: undefined }, { plans: [{ id: 'p', name: 'P' }] }, { weeks: [{ start: WEEK, meals: [], items: [{}] }] }, { ingredients: 'none' }]) {
    expect(() => parseLibrary(JSON.stringify({ ...OLD, ...change }))).toThrow('This is not a meal planner library file.')
  }
})
