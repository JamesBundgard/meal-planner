import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { toDay } from '../domain/dates'
import { parseLibrary } from '../domain/libraryFile'
import type { Plan } from '../domain/plan'
import type { Recipe } from '../domain/recipe'
import { db } from './db'
import { exportCollection, exportEverything, exportPlan, exportRecipe, type LibraryFile } from './exportLibrary'
import { importLibrary } from './importLibrary'
import { dinner, reset } from './testing'

const recipe = (id: string, name: string, ingredients = ['salt']): Recipe => ({
  id, name, collectionId: 'saved', servings: 4, steps: ['Cook.'], link: '', notes: '', tags: ['Main'], rating: undefined,
  ingredients: ingredients.map((text) => ({ text, ingredientId: text, amount: undefined, substitutions: [{ text: 'chives', ingredientId: 'chives' }] })),
})
const plan = (id: string, name: string, recipeIds: string[]): Plan => ({
  id, name, collectionId: 'saved', overview: 'Easy.', meals: recipeIds.map((recipeId, day) => dinner(day, recipeId, { servings: 2 })),
})
const picture = (text: string) => `data:image/webp;base64,${btoa(text)}`

const content = async () => JSON.stringify(await Promise.all([db.recipes, db.recipeImages, db.plans, db.collections, db.ingredients].map((table) => table.toArray())))
/** Through the text of a file, as the app does it. */
const reload = (file: LibraryFile | null) => parseLibrary(JSON.stringify(file!.library))
const ids = (file: LibraryFile | null) => file!.library.recipes.map(({ id }) => id).sort()

beforeEach(async () => {
  await reset()
  await db.ingredients.bulkPut(['salt', 'peas', 'chives', 'unused'].map((id) => ({ id, name: id, aliases: [`${id}!`], section: 'frozen' as const, isStaple: true })))
  await db.recipes.bulkPut([
    recipe('rice', 'Rice, plain'), { ...recipe('fried', 'Fried “rice”', ['peas']), collectionId: 'book' }, recipe('soup', 'Soup'),
    // Two recipes can have one name, and one of them is in a plan.
    recipe('soup2', 'Soup', ['peas']),
  ])
  await db.recipeImages.bulkPut(['rice', 'fried', 'soup'].map((recipeId) => ({ recipeId, src: picture(recipeId) })))
  await db.collections.bulkPut([{ id: 'book', name: 'My Book' }, { id: 'empty', name: 'Empty' }])
  await db.plans.bulkPut([{ ...plan('p1', 'Busy Week 02', ['fried', 'gone']), collectionId: 'book' }, { ...plan('p2', 'Plan 3', ['soup']), collectionId: 'saved' }])
})

test('a recipe comes with its picture and the ingredients it uses', async () => {
  const file = await exportRecipe('fried')
  expect(file).toMatchObject({ filename: 'recipe-fried-rice.json', library: { plans: [] } })
  expect(ids(file)).toEqual(['fried'])
  expect(file!.library.ingredients.map(({ id }) => id)).toEqual(['chives', 'peas'])
  expect(file!.library.images).toEqual({ fried: picture('fried') })
  expect(await exportRecipe('gone')).toBeNull()
})

test('a plan comes with every recipe it needs', async () => {
  const file = await exportPlan('p1')
  expect(file).toMatchObject({ filename: 'plan-busy-week-02.json', library: { plans: [{ id: 'p1' }] } })
  expect(ids(file)).toEqual(['fried'])
  // The meal of a deleted recipe is left out, or the file could not be imported anywhere else.
  expect(file!.library.plans[0]!.meals).toHaveLength(1)
  expect(await exportPlan('gone')).toBeNull()
})

test('a collection comes with its plans and their recipes', async () => {
  const file = await exportCollection('book')
  expect(file!.filename).toBe('collection-my-book.json')
  expect(file!.library.collections).toEqual([{ id: 'book', name: 'My Book' }])
  expect(file!.library.plans).toMatchObject([{ id: 'p1', collectionId: 'book' }])
  expect(ids(file)).toEqual(['fried'])
  expect(await exportCollection('gone')).toBeNull()
})

test('a collection comes with its other recipes, and with those that its plans use from elsewhere', async () => {
  await db.recipes.put({ ...recipe('side', 'Side'), collectionId: 'book' })
  await db.recipes.put(recipe('old', 'Old'))
  await db.plans.put({ ...plan('p1', 'Busy Week 02', ['fried', 'rice', 'old']), collectionId: 'book' })
  const file = await exportCollection('book')
  expect(file!.library.recipes.map(({ id, collectionId }) => [id, collectionId]).sort()).toEqual([['fried', 'book'], ['old', 'saved'], ['rice', 'saved'], ['side', 'book']])
  await reset()
  await importLibrary(reload(file))
  expect((await db.recipes.toArray()).map(({ id, collectionId }) => [id, collectionId])).toEqual([['fried', 'book'], ['old', 'saved'], ['rice', 'saved'], ['side', 'book']])
  expect(await db.collections.toArray()).toEqual([{ id: 'book', name: 'My Book' }, { id: 'saved', name: 'Saved' }])
})

test('importing any export straight back changes nothing', async () => {
  const before = await content()
  expect(await importLibrary(reload(await exportEverything()))).toMatchObject({ added: [], recipesAdded: 0, recipesUpdated: 0, unchanged: 4 })
  expect(await importLibrary(reload(await exportPlan('p1')))).toMatchObject({ added: [], unchanged: 1 })
  expect(await importLibrary(reload(await exportCollection('book')))).toMatchObject({ added: [], unchanged: 1 })
  expect(await importLibrary(reload(await exportRecipe('fried')))).toMatchObject({ recipesAdded: 0, unchanged: 1 })
  expect(await content()).toBe(before)
})

test('everything comes back in an empty app', async () => {
  const file = await exportEverything()
  expect(file!.filename).toBe(`meal-planner-${toDay(new Date())}.json`)
  // Names of recipes in plans are up to date in the file.
  for (const { id, meals } of file!.library.plans) await db.plans.update(id, { meals })
  const before = await content()
  await reset()
  expect(await importLibrary(reload(file))).toMatchObject({ added: ['Busy Week 02', 'Plan 3'], collectionsAdded: ['My Book', 'Empty'], recipesAdded: 4, renamed: [] })
  expect(JSON.parse(await content())).toEqual(JSON.parse(before))
})

test('a changed recipe is a conflict, and an overwrite restores it', async () => {
  const file = reload(await exportRecipe('soup2'))
  await db.recipes.update('soup2', { notes: 'More salt' })
  const outcome = await importLibrary(file)
  expect(outcome).toEqual({ conflicts: { plans: [], recipes: [{ id: 'soup2', name: 'Soup' }], canKeep: true } })
  if (!('conflicts' in outcome)) throw new Error()
  await importLibrary(file, { decision: 'keep' })
  expect((await db.recipes.get('soup2'))!.notes).toBe('More salt')
  await importLibrary(file, { decision: outcome.conflicts })
  expect((await db.recipes.get('soup2'))!.notes).toBe('')
})

test('a different picture is a conflict', async () => {
  const file = reload(await exportRecipe('rice'))
  file.images.rice = picture('new')
  expect(await importLibrary(file)).toMatchObject({ conflicts: { recipes: [{ id: 'rice' }] } })
})

test.each([
  ['Crème Brûlée (Plan 2)', 'recipe-creme-brulee-plan-2.json'],
  ['Mac & Cheese / "Best"', 'recipe-mac-cheese-best.json'],
  ["Mom's ../.. Pie", 'recipe-moms-pie.json'],
  ['餃子', 'recipe-餃子.json'],
  ['!!!', 'recipe.json'],
])('%s is saved as %s', async (name, filename) => {
  await db.recipes.put(recipe('x', name))
  expect((await exportRecipe('x'))!.filename).toBe(filename)
})

test('two plans with one name get their own names in the file', async () => {
  await db.plans.put(plan('p3', 'plan 3', ['rice']))
  expect(reload(await exportEverything()).plans.map(({ name }) => name)).toEqual(['Busy Week 02', 'Plan 3', 'plan 3 (2)'])
})
