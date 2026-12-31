import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { makeIngredient } from '../domain/ingredient'
import { IngredientIndex, readEntries } from '../domain/ingredientIndex'
import type { ItemKey } from '../domain/itemKey'
import { parseLibrary } from '../domain/libraryFile'
import type { Amount } from '../domain/units'
import { formatAmounts } from '../ui/formatAmounts'
import { db } from './db'
import { exportEverything, toBlob } from './exportLibrary'
import { importLibrary } from './importLibrary'
import { mergeIngredient } from './ingredients'
import { listMeals, moveMeal, putMeal, removeMeal, replaceMeal, setMealServings } from './meals'
import { applyPlan } from './plans'
import { deleteRecipe, getRecipe, saveRecipe } from './recipes'
import { addItem, checkTyped, listTyped, listWeeks, readDetails, setBought, setOwnAmounts, takeOff } from './shopping'
import { dinner, reset } from './testing'

const WEEK = '2026-12-28'
const TUESDAY = '2026-12-29'
const NEXT = '2027-01-04'
const LIST = ['Rice', 'Beans', 'Onions', 'Brown rice'].map((name) => makeIngredient(name, new Set()))
const RICE: ItemKey = { kind: 'ingredient', id: 'rice' }
const draft = (name: string, lines: string[]) =>
  ({ name, collectionId: 'saved', servings: 4, steps: [], link: '', notes: '', tags: [], ingredients: lines.flatMap((line) => readEntries(line, new IngredientIndex(LIST))) })
const recipe = async (id: string) => (await getRecipe(id))!
const monday = async () => (await listMeals(WEEK)).find(({ date }) => date === WEEK)!
const find = async (id: string, week = WEEK) => (await listWeeks(WEEK)).find((list) => list.week === week)?.items.find(({ key }) => key.kind === 'ingredient' && key.id === id)
const rice = async (week = WEEK) => {
  const item = await find('rice', week)
  return item && formatAmounts(item.amounts)
}
const choose = (...amounts: Amount[]) => setOwnAmounts(WEEK, RICE, amounts)
const save = async () => parseLibrary(await toBlob((await exportEverything())!.library).text())

beforeEach(async () => {
  await reset()
  await db.ingredients.bulkPut(LIST)
  await saveRecipe(draft('Pilaf', ['2 cups rice', '1 onion']), 'pilaf')
  await saveRecipe(draft('Chili', ['1 pound beans']), 'chili')
  await putMeal({ date: WEEK, slot: 'dinner' }, await recipe('pilaf'))
  await putMeal({ date: NEXT, slot: 'dinner' }, await recipe('pilaf'))
  await choose({ quantity: 5, unit: 'cup' })
  await setOwnAmounts(NEXT, RICE, [{ quantity: 1, unit: 'bag' }])
})

test('an amount that someone chose counts for its week only, and changes no recipe or meal', async () => {
  expect([await rice(), await rice(NEXT)]).toEqual(['5 cups', '1 bag'])
  expect(formatAmounts((await find('rice'))!.planned!)).toBe('2 cups')
  expect(formatAmounts((await readDetails(WEEK, RICE))!.uses[0]!.amounts)).toBe('2 cups')
  expect(await monday()).toMatchObject({ servings: 4 })
  // The planned amount, or none, is no choice of its own.
  await choose({ quantity: 2, unit: 'cup' })
  await setOwnAmounts(NEXT, RICE, [])
  expect(await db.ownAmounts.count()).toBe(0)
  expect([await rice(), await rice(NEXT)]).toEqual(['2 cups', '2 cups'])
})

const CHANGES: Record<string, () => Promise<unknown>> = {
  'adding a meal': async () => putMeal({ date: TUESDAY, slot: 'dinner' }, await recipe('chili')),
  'replacing a meal': async () => putMeal({ date: WEEK, slot: 'dinner' }, await recipe('chili')),
  'another random meal': async () => replaceMeal(await monday(), await recipe('chili')),
  'removing a meal': async () => removeMeal((await monday()).id),
  'other servings': async () => setMealServings((await monday()).id, 6),
  'using a plan': async () => applyPlan({ id: 'p', collectionId: 'saved', name: 'Plan', overview: '', meals: [dinner(2, 'chili')] }, WEEK),
  'a changed recipe': async () => saveRecipe(draft('Pilaf', ['2 cups rice', '3 onions']), 'pilaf'),
  'a deleted recipe': async () => deleteRecipe('pilaf'),
}

for (const [name, change] of Object.entries(CHANGES)) {
  test(`${name} brings back what the week needs, and leaves items added by hand alone`, async () => {
    await addItem({ ingredientId: 'rice' }, { quantity: 3, unit: 'bag' })
    await addItem({ name: 'Soap', section: 'other' })
    await checkTyped((await listTyped())[1]!.id, true)
    const typed = await listTyped()
    await change()
    expect(await db.ownAmounts.where('week').equals(WEEK).count()).toBe(0)
    expect(['2 cups', '3 cups', undefined]).toContain(await rice())
    expect(await listTyped()).toEqual(typed)
    // Both weeks use the recipe, but only one of them has the meal.
    expect(await rice(NEXT)).toBe(name.includes('recipe') ? (name.includes('deleted') ? undefined : '2 cups') : '1 bag')
  })
}

test('a move to another week changes both weeks, and one within the week neither', async () => {
  const { id } = await monday()
  await moveMeal(id, { date: TUESDAY, slot: 'lunch' })
  await putMeal({ date: WEEK, slot: 'lunch' }, 'leftovers')
  await saveRecipe({ ...draft('Pilaf', ['2 cups rice, rinsed', '1 onion']), notes: 'Good' }, 'pilaf')
  expect([await rice(), await rice(NEXT)]).toEqual(['5 cups', '1 bag'])
  await moveMeal(id, { date: '2027-01-05', slot: 'dinner' })
  expect([await rice(), await rice(NEXT)]).toEqual([undefined, '4 cups'])
})

test('a tick covers the amount that was chosen', async () => {
  await setBought(WEEK, RICE, true)
  await choose({ quantity: 4, unit: 'cup' })
  expect(await find('rice')).toMatchObject({ isChecked: true })
  await choose({ quantity: 6, unit: 'cup' })
  expect(await find('rice')).toMatchObject({ isChecked: false })
  await takeOff(WEEK, RICE)
  expect(await find('rice')).toBeUndefined()
  await setMealServings((await monday()).id, 8)
  expect(await rice()).toBeUndefined()
  await setMealServings((await monday()).id, 16)
  expect(await rice()).toBe('8 cups')
})

test('merging ends the choices for the two, and no others', async () => {
  await setOwnAmounts(WEEK, { kind: 'ingredient', id: 'onions' }, [{ quantity: 9 }])
  await mergeIngredient('brown-rice', 'rice')
  expect(await rice()).toBe('2 cups')
  expect(formatAmounts((await find('onions'))!.amounts)).toBe('9')
})

test('an export has the chosen amounts and the items added by hand, and an import brings them back', async () => {
  await addItem({ name: 'Soap', section: 'other' }, { quantity: 2, unit: 'bottle' })
  const [file, typed, own] = [await save(), await listTyped(), await db.ownAmounts.toArray()]
  expect(await importLibrary(file)).toMatchObject({ weeksAdded: [], itemsAdded: 0 })
  expect(await db.ownAmounts.toArray()).toEqual(own)
  await reset()
  expect(await importLibrary(file)).toMatchObject({ weeksAdded: [WEEK, NEXT], itemsAdded: 1 })
  expect([await rice(), await rice(NEXT)]).toEqual(['5 cups', '1 bag'])
  expect(await listTyped()).toEqual(typed)
})

test('an imported week replaces the chosen amounts of the own one', async () => {
  const file = await save()
  await choose({ quantity: 7, unit: 'cup' })
  const asks = await importLibrary(file)
  expect(asks).toMatchObject({ weekConflicts: [{ start: WEEK }] })
  await importLibrary(file, { weekDecision: 'keep' })
  expect(await rice()).toBe('7 cups')
  await importLibrary(file, { weekDecision: 'weekConflicts' in asks ? asks.weekConflicts : [] })
  expect(await rice()).toBe('5 cups')
})

test('an import that changes a recipe brings back what the weeks here need', async () => {
  const { weeks: _, ...file } = await save()
  file.recipes = file.recipes.map((own) => (own.id === 'pilaf' ? { ...own, servings: 2 } : own))
  const asks = await importLibrary(file)
  await importLibrary(file, { decision: 'conflicts' in asks ? asks.conflicts : undefined })
  expect([await rice(), await rice(NEXT)]).toEqual(['4 cups', '4 cups'])
})

test('a file finds the ingredient of an item under its id here', async () => {
  await addItem({ name: 'Soap', section: 'other' })
  const file = await save()
  await reset()
  await db.ingredients.put({ ...makeIngredient('Soap', new Set()), id: 'my-soap' })
  await importLibrary(file)
  expect(await listTyped()).toMatchObject([{ ingredientId: 'my-soap', name: 'Soap' }])
})

test('a file from before these amounts still opens', async () => {
  const text = JSON.stringify(await save(), (key, value: unknown) => (key === 'ownAmounts' ? undefined : key === 'typedItems' ? [{ id: 't', text: '2 cups milk', checked: false, createdAt: 1 }] : value))
  await reset()
  await importLibrary(parseLibrary(text))
  expect(await rice()).toBe('2 cups')
  expect(await listTyped()).toMatchObject([{ text: '2 cups milk', name: 'milk' }])
})
