import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { makeIngredient } from '../domain/ingredient'
import { IngredientIndex, readEntries } from '../domain/ingredientIndex'
import { UserError } from '../domain/userError'
import { formatAmounts } from '../ui/formatAmounts'
import { db } from './db'
import { deleteIngredient, getIngredient, listIngredients, listUnmatched, mergeIngredient, saveIngredient } from './ingredients'
import { putMeal } from './meals'
import { getRecipe, saveRecipe } from './recipes'
import { listWeeks, setBought } from './shopping'
import { reset } from './testing'

const WEEK = '2026-12-28'
const LIST = ['Cheddar', 'Sharp cheddar', 'Salt', 'Milk'].map((name) => makeIngredient(name, new Set()))
const draft = (name: string, lines: string[]) => ({
  name, collectionId: 'saved', servings: 4, steps: [], link: '', notes: '', tags: [], ingredients: lines.flatMap((line) => readEntries(line, new IngredientIndex(LIST))),
})
const item = async (id: string) => (await listWeeks(WEEK))[0]!.items.find(({ key }) => key.kind === 'ingredient' && key.id === id)

beforeEach(async () => {
  await reset()
  await db.ingredients.bulkPut(LIST)
  await saveRecipe(draft('Mac', ['8 ounces cheddar (2 cups)', '4 ounces sharp cheddar (1 cup)', '1 zorb']), 'mac')
  await saveRecipe({ ...draft('Pie', ['1 teaspoon salt']), ingredients: [{ text: '1 teaspoon salt', ingredientId: 'salt', substitutions: [{ text: 'cheddar', ingredientId: 'cheddar' }] }] }, 'pie')
})

test('lists ingredients with the recipes that use them, and lines without one', async () => {
  expect((await listIngredients()).map(({ name, recipes }) => [name, recipes])).toEqual([['Cheddar', 2], ['Milk', 0], ['Salt', 1], ['Sharp cheddar', 1]])
  expect(await listUnmatched()).toEqual([{ text: '1 zorb', recipe: 'Mac', recipeId: 'mac' }])
  expect((await getIngredient('cheddar'))!.recipes.map(({ name }) => name)).toEqual(['Mac', 'Pie'])
  expect(await getIngredient('gone')).toBeNull()
})

test('names and aliases mean one ingredient only', async () => {
  await saveIngredient({ ...LIST[0]!, name: ' Cheddar  cheese ', aliases: ['cheddar', '', 'Cheddar', 'cheddar cheeses'] })
  expect(await db.ingredients.get('cheddar')).toMatchObject({ name: 'Cheddar cheese', aliases: ['cheddar'] })
  await expect(saveIngredient({ ...LIST[3]!, name: 'cheddar' })).rejects.toThrow('Cheddar cheese')
  await expect(saveIngredient({ ...LIST[3]!, aliases: ['Salts'] })).rejects.toThrow(UserError)
  await expect(saveIngredient({ ...LIST[3]!, name: ' ' })).rejects.toThrow(UserError)
})

test('an ingredient in use can’t be deleted', async () => {
  await expect(deleteIngredient('cheddar')).rejects.toThrow('2 recipes use')
  await deleteIngredient('milk')
  expect(await db.ingredients.get('milk')).toBeUndefined()
})

test('merging moves recipes, substitutions and shopping lists', async () => {
  await putMeal({ date: WEEK, slot: 'dinner' }, (await getRecipe('mac'))!)
  await setBought(WEEK, { kind: 'ingredient', id: 'sharp-cheddar' }, true)
  await db.ingredients.update('sharp-cheddar', { section: 'frozen' })
  await mergeIngredient('cheddar', 'sharp-cheddar')
  expect(await db.ingredients.get('cheddar')).toBeUndefined()
  expect(await db.ingredients.get('sharp-cheddar')).toMatchObject({ aliases: ['Cheddar'], section: 'frozen' })
  expect((await getRecipe('mac'))!.ingredients.map(({ ingredientId }) => ingredientId)).toEqual(['sharp-cheddar', 'sharp-cheddar', undefined])
  expect((await getRecipe('pie'))!.ingredients[0]!.substitutions[0]!.ingredientId).toBe('sharp-cheddar')
  const joined = await item('sharp-cheddar')
  // Only one of the two was bought.
  expect(joined).toMatchObject({ isChecked: false, name: 'Sharp cheddar' })
  expect(formatAmounts(joined!.amounts)).toBe('12 oz')
  expect(await db.purchases.count()).toBe(0)
})

test('merging keeps the tick when both were bought, also while the plan needs neither', async () => {
  await putMeal({ date: WEEK, slot: 'dinner' }, (await getRecipe('mac'))!)
  for (const id of ['cheddar', 'sharp-cheddar']) await setBought(WEEK, { kind: 'ingredient', id }, true)
  await db.meals.clear()
  await mergeIngredient('cheddar', 'sharp-cheddar')
  await putMeal({ date: WEEK, slot: 'dinner' }, (await getRecipe('mac'))!)
  expect(await item('sharp-cheddar')).toMatchObject({ isChecked: true })
})

test('saving a recipe adds what it uses to the list, and nothing else', async () => {
  const zorb = makeIngredient('Zorbs', new Set())
  const recipe = { ...draft('Stew', ['1 blue zorb']), ingredients: [{ text: '1 blue zorb', ingredientId: 'zorbs', substitutions: [] }] }
  await saveRecipe(recipe, 'stew', {
    created: [zorb, makeIngredient('Unused', new Set())],
    aliases: [{ id: 'zorbs', alias: 'Blue zorb' }, { id: 'zorbs', alias: 'Salt' }, { id: 'milk', alias: 'Whole milk' }],
  })
  expect(await db.ingredients.get('zorbs')).toMatchObject({ aliases: ['blue zorb'] })
  expect(await db.ingredients.get('unused')).toBeUndefined()
  expect(await db.ingredients.get('milk')).toMatchObject({ aliases: [] })
})
