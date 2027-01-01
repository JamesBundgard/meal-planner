import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, expect, test } from 'vitest'
import { makeIngredient } from '../domain/ingredient'
import { formatAmounts } from '../ui/formatAmounts'
import { db, PlannerDb } from './db'
import { moveToHome } from './home'
import { deleteIngredient, mergeIngredient } from './ingredients'
import { addItem, checkTyped, listTyped, removeTyped, setTypedAmount } from './shopping'
import { addText, reset } from './testing'

beforeEach(reset)

const shown = async () => (await listTyped()).map(({ name, amounts }) => `${name} ${formatAmounts(amounts)}`.trim())

test('a new ingredient is found the next time, also in another spelling', async () => {
  expect(await addItem({ name: ' dish  soap ', section: 'other' }, { quantity: 2, unit: 'bottle' })).toBe('Dish soap')
  await addItem({ name: 'Dish Soaps', section: 'dry' })
  expect(await db.ingredients.toArray()).toMatchObject([{ id: 'dish-soap', name: 'Dish soap', section: 'other' }])
  // Both can be from the same millisecond, so their order is not certain.
  expect((await shown()).sort()).toEqual(['Dish soap', 'Dish soap 2 bottles'])
  await expect(addItem({ ingredientId: 'gone' })).rejects.toThrow('no longer exists')
  await expect(addItem({ name: ' ', section: 'other' })).rejects.toThrow()
  expect(await db.ingredients.count()).toBe(1)
})

test('moves only checked items, and removes one', async () => {
  for (const text of ['Milk', 'Eggs', 'Bread']) await addText(text)
  const [milk, eggs, bread] = await listTyped()
  await checkTyped(milk!.id, true)
  await moveToHome({ typedIds: [milk!.id, eggs!.id, bread!.id] })
  await removeTyped(bread!.id)
  expect(await shown()).toEqual(['Eggs'])
})

test('the amount can be changed and left out again, also for older items with it in their text', async () => {
  for (const text of ['2 cups milk', 'Paper towels', '2 bags zorbs', '3 limes, the green ones']) await addText(text)
  expect(await shown()).toEqual(['milk 2 cups', 'Paper towels', 'zorbs 2 bags', '3 limes, the green ones'])
  const [milk, towels] = await listTyped()
  await setTypedAmount(milk!.id, { quantity: 4, unit: 'tablespoon' })
  await setTypedAmount(towels!.id, { quantity: 3 })
  expect((await shown()).slice(0, 2)).toEqual(['milk 4 tbsp', 'Paper towels 3'])
  await setTypedAmount(milk!.id, undefined)
  expect((await shown())[0]).toBe('milk')
})

test('an item follows its ingredient when that is merged, and keeps its name when it is deleted', async () => {
  await db.ingredients.bulkPut(['Zorb', 'Blue zorb'].map((name) => makeIngredient(name, new Set())))
  await addItem({ ingredientId: 'blue-zorb' }, { quantity: 2 })
  await mergeIngredient('blue-zorb', 'zorb')
  expect(await listTyped()).toMatchObject([{ name: 'Zorb', key: { kind: 'ingredient', id: 'zorb' } }])
  await deleteIngredient('zorb')
  expect(await shown()).toEqual(['Blue zorb 2'])
})

test('a database of the version before opens with all that is in it', async () => {
  const name = 'before'
  const old = new Dexie(name)
  old.version(1).stores({
    recipes: 'id', recipeImages: 'recipeId', ingredients: 'id', collections: 'id', plans: 'id',
    meals: 'id, date', purchases: 'id, week', typedItems: 'id, createdAt', choices: 'key',
  })
  await old.table('typedItems').add({ id: 'a', text: 'Bread', checked: true, createdAt: 1 })
  old.close()
  const now = new PlannerDb(name)
  expect(await now.typedItems.toArray()).toEqual([{ id: 'a', text: 'Bread', checked: true, createdAt: 1 }])
  expect(await now.ownAmounts.count()).toBe(0)
  now.close()
})
