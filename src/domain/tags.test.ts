import { expect, test } from 'vitest'
import { cleanTags, findRecipes, tagsIn } from './tags'

const recipes = [
  { name: 'Chicken soup', tags: ['Main', 'Chicken', 'Quick'] },
  { name: 'Roast chicken', tags: ['Main', 'Chicken'] },
  { name: 'Bean soup', tags: ['Pantry', 'No Meat', 'quick'] },
]

test('drops empty and repeated tags, and keeps the spelling in use', () => {
  expect(cleanTags([' Quick', 'quick', '', 'date  night'])).toEqual(['Quick', 'Date Night'])
  expect(cleanTags(['QUICK', 'New'], ['Quick', 'Beef'])).toEqual(['Quick', 'New'])
})

test('every word gets a capital, and other letters stay as typed', () => {
  expect(cleanTags(['no meat', 'BBQ', 'one-pot', 'école du soir', "mom's McRib", '30 min'])).toEqual(['No Meat', 'BBQ', 'One-Pot', 'École Du Soir', "Mom's McRib", '30 Min'])
})

test('lists every tag once, kinds of recipe first', () => {
  expect(tagsIn(recipes)).toEqual(['Main', 'Pantry', 'Quick', 'Chicken', 'No Meat'])
})

test('finds recipes that have all of the tags and the text', () => {
  const names = (text: string, tags: string[]) => findRecipes(recipes, text, tags).map(({ name }) => name)
  expect(names('', [])).toHaveLength(3)
  expect(names('', ['Quick'])).toEqual(['Chicken soup', 'Bean soup'])
  expect(names('', ['Chicken', 'Quick'])).toEqual(['Chicken soup'])
  expect(names('SOUP', ['main'])).toEqual(['Chicken soup'])
  expect(names('', ['Chicken', 'No Meat'])).toEqual([])
})
