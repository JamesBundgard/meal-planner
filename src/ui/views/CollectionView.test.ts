// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { db } from '../../data/db'
import { getRecipe, saveRecipe } from '../../data/recipes'
import { reset } from '../../data/testing'
import { makeIngredient } from '../../domain/ingredient'
import { IngredientIndex, readEntries } from '../../domain/ingredientIndex'
import { openApp, type Screen } from '../testing'

let screen: Screen
const title = () => screen.page.find('h1').text()

beforeEach(reset)
afterEach(() => {
  screen.page.unmount()
  vi.unstubAllGlobals()
})

test('a collection is made, renamed and deleted, but not while it holds something', async () => {
  screen = await openApp('/collections')
  await screen.press('New collection')
  await screen.page.get('dialog input').setValue('Book')
  await screen.page.get('dialog form').trigger('submit')
  await screen.press('Book')
  await screen.press('Edit Book')
  await screen.page.get('dialog input').setValue('My Book')
  await screen.page.get('dialog form').trigger('submit')
  await vi.waitFor(() => expect(title()).toBe('My Book'))

  const { id } = (await db.collections.toArray()).find(({ name }) => name === 'My Book')!
  await saveRecipe({ name: 'Soup', collectionId: id, servings: 4, ingredients: [], steps: [], link: '', notes: '', tags: [] }, 'soup')
  await screen.press('More for My Book')
  await screen.press('Delete')
  await vi.waitFor(() => expect(screen.page.get('.toast').text()).toContain('still has plans or recipes'))
  await db.recipes.clear()
  await screen.press('More for My Book')
  await screen.press('Delete')
  await vi.waitFor(() => expect(title()).toBe('Collections'))
  expect((await db.collections.toArray()).map(({ name }) => name)).toEqual(['Saved'])
})

test('an ingredient is changed and merged from its own page', async () => {
  vi.stubGlobal('confirm', () => true)
  const list = ['Rice', 'White rice'].map((name) => makeIngredient(name, new Set()))
  await db.ingredients.bulkPut(list)
  await saveRecipe({ name: 'Pilaf', collectionId: 'saved', servings: 4, ingredients: readEntries('2 cups white rice', new IngredientIndex(list)), steps: [], link: '', notes: '', tags: [] }, 'pilaf')
  screen = await openApp('/recipes/ingredients')
  await screen.press('White rice')
  await screen.press('Edit White rice')
  await screen.page.get('dialog input').setValue('Plain rice')
  await screen.page.get('dialog form').trigger('submit')
  await vi.waitFor(() => expect(title()).toBe('Plain rice'))
  await screen.press('More for Plain rice')
  await screen.press('Merge into another')
  await vi.waitFor(() => expect(screen.page.findAll('dialog option')).toHaveLength(1))
  await screen.page.get('dialog input').setValue('rice')
  await screen.page.get('dialog form').trigger('submit')
  await vi.waitFor(() => expect(title()).toBe('Rice'))
  await vi.waitFor(async () => expect((await getRecipe('pilaf'))!.ingredients[0]).toMatchObject({ ingredientId: 'rice' }))
  expect((await db.ingredients.toArray()).map(({ name }) => name)).toEqual(['Rice'])
})
