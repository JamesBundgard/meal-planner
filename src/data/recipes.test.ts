import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { normalizeLink, toSteps } from '../domain/recipe'
import { db } from './db'
import { deleteRecipe, getRecipe, listRecipes, saveRecipe, type RecipeDraft } from './recipes'

const draft = (name: string): RecipeDraft => ({ name, collectionId: 'saved', servings: 4, ingredients: [], steps: [], link: '', notes: '', tags: [] })

beforeEach(() => db.recipes.clear())

test('saves, updates and deletes a recipe', async () => {
  const id = await saveRecipe(draft('Chili'))
  await saveRecipe({ ...draft('Bean chili'), servings: 6 }, id)
  expect(await listRecipes()).toHaveLength(1)
  expect(await getRecipe(id)).toMatchObject({ name: 'Bean chili', servings: 6 })
  await deleteRecipe(id)
  expect(await getRecipe(id)).toBeNull()
})

test('tags are stored with capitals and without repeats', async () => {
  const id = await saveRecipe({ ...draft('Old'), tags: ['main', 'top rated', 'Main'] })
  expect((await getRecipe(id))!.tags).toEqual(['Main', 'Top Rated'])
})

test('lists recipes by name, ignoring case', async () => {
  for (const name of ['tacos', 'Chili', 'Burgers']) await saveRecipe(draft(name))
  expect((await listRecipes()).map((r) => r.name)).toEqual(['Burgers', 'Chili', 'tacos'])
})

test('drops typed step numbers but keeps amounts', () => {
  expect(toSteps('1. Boil water\n\n2) Add 2 eggs\n350 g pasta goes in')).toEqual([
    'Boil water',
    'Add 2 eggs',
    '350 g pasta goes in',
  ])
})

test('accepts only web addresses as links', () => {
  expect(normalizeLink('example.com/chili')).toBe('https://example.com/chili')
  expect(normalizeLink('')).toBe('')
  expect(normalizeLink('javascript:alert(1)')).toBeNull()
  expect(normalizeLink('not a link')).toBeNull()
})

test('refuses a recipe that can’t be right', async () => {
  for (const [change, message] of [
    [{ name: '  ' }, 'needs a name'], [{ servings: 0 }, 'servings above 0'], [{ servings: NaN }, 'servings above 0'],
    [{ link: 'javascript:alert(1)' }, 'not a web address'], [{ rating: 11 }, 'from 0 to 10'], [{ activeMinutes: -5 }, 'active minutes'],
  ] as const) {
    await expect(saveRecipe({ ...draft('Chili'), ...change })).rejects.toThrow(message)
  }
  expect(await db.recipes.count()).toBe(0)
  const id = await saveRecipe({ ...draft(' Chili '), link: 'example.com/chili' })
  expect(await getRecipe(id)).toMatchObject({ name: 'Chili', link: 'https://example.com/chili' })
})
