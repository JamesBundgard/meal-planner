import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { UserError } from '../domain/userError'
import { deleteCollection, listCollections, listContents, saveCollection } from './collections'
import { db, PlannerDb } from './db'
import { listMeals } from './meals'
import { applyPlan, changePlan, deletePlan } from './plans'
import { saveRecipe } from './recipes'
import { dinner, reset } from './testing'

const recipe = (name: string, collectionId = 'saved') => ({ name, collectionId, servings: 2, ingredients: [], steps: [], link: '', notes: '', tags: [] })

const plan = (id: string, name: string, collectionId = 'saved') => ({ id, name, overview: '', meals: [], collectionId })
const groups = async () => (await listContents()).map(({ collection, plans }) => [collection.name, plans.map(({ id }) => id)])

beforeEach(async () => {
  await reset()
  await db.collections.put({ id: 'book', name: 'Book 2' })
  await db.plans.bulkPut([plan('a', 'Week 10', 'book'), plan('b', 'week 2', 'book'), plan('c', 'Week 1')])
})

test('groups plans by name, with "Saved" first', async () => {
  await saveCollection('book 1', 'new')
  expect(await groups()).toEqual([['Saved', ['c']], ['book 1', []], ['Book 2', ['b', 'a']]])
})

test('names are unique, and "Saved" keeps its name', async () => {
  await saveCollection('  My   book ', 'book')
  expect(await listCollections()).toEqual([{ id: 'saved', name: 'Saved' }, { id: 'book', name: 'My book' }])
  await saveCollection('MY BOOK', 'book')
  for (const [name, id] of [['my book'], ['saved'], [' '], ['Other', 'saved']] as const) await expect(saveCollection(name, id)).rejects.toThrow(UserError)
  expect(await db.collections.count()).toBe(2)
})

test('only an empty collection can be deleted', async () => {
  await expect(deleteCollection('book')).rejects.toThrow('still has plans')
  for (const id of ['a', 'b']) await changePlan(id, { collectionId: 'saved' })
  await deleteCollection('book')
  expect(await groups()).toEqual([['Saved', ['c', 'b', 'a']]])
})

test('a collection with only recipes can’t be deleted, and neither can "Saved"', async () => {
  await saveCollection('Sides', 'sides')
  await saveRecipe(recipe('Rice', 'sides'), 'rice')
  await expect(deleteCollection('sides')).rejects.toThrow('or recipes')
  expect((await listContents()).map(({ collection, recipes }) => [collection.id, recipes.map(({ id }) => id)])).toEqual([['saved', []], ['book', []], ['sides', ['rice']]])
  await saveRecipe(recipe('Rice'), 'rice')
  await deleteCollection('sides')
  await expect(deleteCollection('saved')).rejects.toThrow('can’t be deleted')
})

test('a plan can’t move to where its name is taken', async () => {
  await db.plans.put(plan('e', 'WEEK 1', 'book'))
  await expect(changePlan('e', { collectionId: 'saved' })).rejects.toThrow('already has a plan')
  await expect(changePlan('a', { collectionId: 'gone' })).rejects.toThrow('no longer exists')
  await changePlan('c', { collectionId: 'saved' })
})

test('a plan can get a name that is free in its collection', async () => {
  await db.plans.put(plan('e', 'Week 1', 'book'))
  await changePlan('a', { name: '  Easy   week ' })
  expect((await db.plans.get('a'))!.name).toBe('Easy week')
  // Its own name in another spelling is free too, and so is one that is only taken elsewhere.
  await changePlan('a', { name: 'EASY week' })
  await changePlan('c', { name: 'Easy week' })
  await expect(changePlan('b', { name: 'easy  Week' })).rejects.toThrow('“Book 2” already has a plan called “EASY week”.')
  await expect(changePlan('b', { name: '  ' })).rejects.toThrow('needs a name')
  await expect(changePlan('gone', { name: 'x' })).rejects.toThrow('no longer exists')
  expect(await groups()).toEqual([['Saved', ['c']], ['Book 2', ['a', 'e', 'b']]])
})

test('deleting a plan keeps its recipes and the weeks filled from it', async () => {
  await saveRecipe(recipe('Rice'), 'rice')
  await db.plans.put({ ...plan('a', 'Week 10', 'book'), meals: [dinner(0, 'rice')] })
  await applyPlan((await db.plans.get('a'))!, '2026-12-28')
  await deletePlan('a')
  expect(await db.plans.get('a')).toBeUndefined()
  expect(await db.recipes.count()).toBe(1)
  expect(await listMeals('2026-12-28')).toMatchObject([{ recipeId: 'rice', name: 'Rice' }])
})

test('a new database has "Saved"', async () => {
  const fresh = new PlannerDb('fresh')
  expect(await fresh.collections.toArray()).toEqual([{ id: 'saved', name: 'Saved' }])
  fresh.close()
})
