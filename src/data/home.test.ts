import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, expect, test } from 'vitest'
import { makeIngredient } from '../domain/ingredient'
import { IngredientIndex, readEntries } from '../domain/ingredientIndex'
import { typedKey, type ItemKey } from '../domain/itemKey'
import { parseLibrary, type Library } from '../domain/libraryFile'
import { homeAmount } from '../ui/formatHome'
import { db, PlannerDb } from './db'
import { exportCollection, exportEverything } from './exportLibrary'
import { addHome, changeHome, getHome, listHome, moveToHome, removeHome } from './home'
import { importLibrary } from './importLibrary'
import { deleteIngredient, getIngredient, mergeIngredient } from './ingredients'
import { putMeal } from './meals'
import { deleteRecipe, getRecipe, saveRecipe } from './recipes'
import { addItem, checkTyped, listTyped, listWeeks, restoreRemoved, setBought, setOwnAmounts } from './shopping'
import { addText, reset } from './testing'

const WEEK = '2026-12-28'
const NEXT = '2027-01-04'
const TODAY = '2026-12-31'
const LIST = ['Rice', 'Zorb', 'Salt', 'Lentils', 'Milk'].map((name) => makeIngredient(name, new Set()))
const of = (id: string): ItemKey => ({ kind: 'ingredient', id })
const at = (date: string) => ({ date, slot: 'dinner' as const })

/** Every table that a move can change. */
const all = async () => Object.fromEntries(await Promise.all(['home', 'ingredients', 'typedItems', 'purchases', 'ownAmounts'].map(async (name) => [name, await db.table(name).toArray()])))
const shown = async () => (await listHome()).map((item) => [item.name, homeAmount(item), item.added, ...(item.expires ? [item.expires] : [])].join(' | '))

beforeEach(async () => {
  await reset()
  await db.ingredients.bulkPut(LIST)
  const ingredients = ['2 cups rice', '1 teaspoon salt', '2 (15-ounce) cans lentils', '3 blorps'].flatMap((line) => readEntries(line, new IngredientIndex(LIST)))
  await saveRecipe({ name: 'Bowl', collectionId: 'saved', servings: 4, steps: [], link: '', notes: '', tags: [], ingredients }, 'bowl')
  for (const week of [WEEK, NEXT]) await putMeal(at(week), (await getRecipe('bowl'))!)
})

test('the cart of a week moves home with the amounts on the list, and an undo brings all of it back', async () => {
  await db.home.bulkPut([
    { ingredientId: 'rice', amounts: [{ quantity: 9, unit: 'pound' }], added: '2026-11-01', expires: '2026-12-01' },
    { ingredientId: 'milk', amounts: [], added: '2026-12-30' },
  ])
  await setOwnAmounts(WEEK, of('rice'), [{ quantity: 5, unit: 'cup' }])
  for (const id of ['rice', 'salt', 'lentils']) await setBought(WEEK, of(id), true)
  await setBought(NEXT, of('rice'), true)
  await addItem({ ingredientId: 'zorb' }, { quantity: 2 })
  await addItem({ ingredientId: 'milk' }, { quantity: 1, unit: 'gallon' })
  // Both can be from the same millisecond, so their order is not certain.
  const typed = await listTyped()
  const [zorb, milk] = ['Zorb', 'Milk'].map((name) => typed.find((item) => item.name === name))
  await checkTyped(zorb!.id, true)
  const before = await all()

  const { count, undo } = await moveToHome({ week: WEEK, typedIds: [zorb!.id, milk!.id] }, TODAY)
  expect(count).toBe(4)
  // What was bought replaces what was there. The milk was not ticked.
  expect(await shown()).toEqual([`Lentils | 30 oz | ${TODAY}`, 'Milk |  | 2026-12-30', `Rice | 5 cups | ${TODAY}`, `Salt |  | ${TODAY}`, `Zorb | 2 | ${TODAY}`])
  const [week, next] = await listWeeks(WEEK)
  expect(week).toMatchObject({ removed: 3, items: [{ name: '3 blorps', isAtHome: false }] })
  expect(next!.items.find(({ name }) => name === 'Rice')).toMatchObject({ isChecked: true, isAtHome: true })
  expect(await listTyped()).toMatchObject([{ name: 'Milk', isAtHome: true }])

  await undo()
  expect(await all()).toEqual(before)
})

test('items of one ingredient become one, and add up', async () => {
  await setBought(WEEK, of('rice'), true)
  await addItem({ ingredientId: 'rice' }, { quantity: 1, unit: 'cup' })
  await addItem({ ingredientId: 'rice' }, { quantity: 1, unit: 'bag' })
  for (const { id } of await listTyped()) await checkTyped(id, true)
  await moveToHome({ week: WEEK, typedIds: (await listTyped()).map(({ id }) => id) }, TODAY)
  expect((await listHome())[0]!.amounts).toHaveLength(2)
  expect(await db.home.count()).toBe(1)
  expect((await shown())[0]).toContain('3 cups')
})

test('items without an ingredient get one, and lose it again with an undo', async () => {
  for (const text of ['2 bags zorbs', '3 limes, the green ones', 'Paper towels']) await addText(text)
  for (const { id } of await listTyped()) await checkTyped(id, true)
  await setBought(WEEK, typedKey('3 blorps'), true)
  const before = await all()
  const { count, undo } = await moveToHome({ week: WEEK, typedIds: (await listTyped()).map(({ id }) => id) }, TODAY)
  expect(count).toBe(4)
  expect(await shown()).toEqual([`Blorps | 3 | ${TODAY}`, `Limes | 3 | ${TODAY}`, `Paper towels |  | ${TODAY}`, `Zorb | 2 bags | ${TODAY}`])
  // The line of the recipe stays bought, although its ingredient is known now.
  expect((await listWeeks(WEEK))[0]!.items.map(({ name }) => name)).not.toContain('3 blorps')
  await restoreRemoved(WEEK)
  expect((await listWeeks(WEEK))[0]!.items.find(({ name }) => name === '3 blorps')).toMatchObject({ isAtHome: true, isChecked: true })
  await undo()
  expect(await all()).toEqual(before)
})

test('the ingredients of a deleted recipe only leave the list', async () => {
  await deleteRecipe('bowl')
  await setBought(WEEK, { kind: 'missing', recipeId: 'bowl' }, true)
  expect(await moveToHome({ week: WEEK }, TODAY)).toMatchObject({ count: 0 })
  expect(await db.home.count()).toBe(0)
  expect(await listWeeks(WEEK)).toMatchObject([{ removed: 1, items: [] }, { items: [{}] }])
})

test('adding by hand replaces what is there, and an undo brings it back', async () => {
  const first = await addHome({ name: 'blue  zorb', section: 'produce' }, { amount: { quantity: 2 }, expires: '2027-01-05' }, '2026-12-01')
  expect(first).toMatchObject({ name: 'Blue zorb', isReplaced: false })
  const second = await addHome({ name: 'Blue zorbs', section: 'other' }, {}, TODAY)
  expect(second.isReplaced).toBe(true)
  expect(await db.home.toArray()).toEqual([{ ingredientId: 'blue-zorb', amounts: [], added: TODAY }])
  await second.undo()
  expect(await shown()).toEqual(['Blue zorb | 2 | 2026-12-01 | 2027-01-05'])
  await first.undo()
  expect(await db.home.count()).toBe(0)
  expect(await db.ingredients.get('blue-zorb')).toBeUndefined()
  await expect(addHome({ ingredientId: 'gone' })).rejects.toThrow('no longer exists')
})

test('changes one thing at a time, and removing can be undone', async () => {
  await addHome({ ingredientId: 'rice' }, { amount: { quantity: 2, unit: 'cup' } }, TODAY)
  await changeHome('rice', { expires: '2027-02-01' })
  await changeHome('rice', { added: '2026-12-20' })
  await changeHome('rice', { amounts: [] })
  expect(await getHome('rice')).toEqual({ ingredientId: 'rice', amounts: [], added: '2026-12-20', expires: '2027-02-01' })
  await changeHome('rice', { expires: undefined })
  expect(await getHome('rice')).toEqual({ ingredientId: 'rice', amounts: [], added: '2026-12-20' })
  const undo = await removeHome('rice')
  expect(await getHome('rice')).toBeNull()
  // A change that comes late doesn't bring it back.
  await changeHome('rice', { added: TODAY })
  expect(await getHome('rice')).toBeNull()
  await undo()
  expect(await getHome('rice')).toMatchObject({ added: '2026-12-20' })
})

test('merging and deleting ingredients keeps it in order', async () => {
  await addHome({ ingredientId: 'zorb' }, { amount: { quantity: 1, unit: 'cup' } }, '2026-12-05')
  await mergeIngredient('zorb', 'milk')
  expect(await shown()).toEqual(['Milk | 1 cup | 2026-12-05'])
  await addHome({ ingredientId: 'rice' }, { amount: { quantity: 2, unit: 'cup' }, expires: '2027-01-09' }, TODAY)
  await mergeIngredient('rice', 'milk')
  expect(await shown()).toEqual(['Milk | 3 cups | 2026-12-05 | 2027-01-09'])
  await deleteRecipe('bowl')
  expect(await getIngredient('milk')).toMatchObject({ isAtHome: true })
  await deleteIngredient('milk')
  expect(await db.home.count()).toBe(0)
})

/** An export of everything through the text of a file. */
const save = async (change = (library: Library): unknown => library) => parseLibrary(JSON.stringify(change((await exportEverything())!.library)))

test('an export of everything has it, and other files leave it alone', async () => {
  await addHome({ ingredientId: 'rice' }, { amount: { quantity: 2, unit: 'cup' }, expires: '2027-01-09' }, TODAY)
  await addHome({ ingredientId: 'zorb' }, {}, TODAY)
  const before = await shown()
  const file = await save()
  expect(await importLibrary(file)).toMatchObject({ homeAdded: 0, homeReplaced: [], homeKept: [] })
  expect((await exportCollection('saved'))!.library).not.toHaveProperty('home')
  // A file from before there was any.
  expect(await importLibrary(await save(({ home: _, ...library }) => library))).toMatchObject({ homeAdded: 0 })
  expect(await shown()).toEqual(before)
  await reset()
  expect(await importLibrary(file)).toMatchObject({ homeAdded: 2 })
  expect(await shown()).toEqual(before)
})

test('an import asks before it replaces food at home, and names it', async () => {
  await addHome({ ingredientId: 'rice' }, { amount: { quantity: 2, unit: 'cup' } }, '2026-12-01')
  await addHome({ ingredientId: 'zorb' }, {}, TODAY)
  const file = await save()
  await addHome({ ingredientId: 'rice' }, {}, TODAY)
  await removeHome('zorb')
  await addHome({ ingredientId: 'milk' }, {}, TODAY)
  const before = await shown()
  const question = (await importLibrary(file)) as { homeConflicts: never[] }
  expect(question).toMatchObject({ homeConflicts: [{ id: 'rice', name: 'Rice', own: { added: TODAY }, file: { added: '2026-12-01' } }] })
  expect(await shown()).toEqual(before)
  // Only what people saw is replaced.
  expect(await importLibrary(file, { homeDecision: [] })).toEqual(question)
  expect(await importLibrary(file, { homeDecision: 'keep' })).toMatchObject({ homeAdded: 1, homeKept: ['Rice'], homeReplaced: [] })
  expect(await shown()).toEqual([`Milk |  | ${TODAY}`, `Rice |  | ${TODAY}`, `Zorb |  | ${TODAY}`])
  expect(await importLibrary(file, { homeDecision: question.homeConflicts })).toMatchObject({ homeAdded: 0, homeReplaced: ['Rice'] })
  expect(await shown()).toEqual([`Milk |  | ${TODAY}`, 'Rice | 2 cups | 2026-12-01', `Zorb |  | ${TODAY}`])
})

test('an import finds the ingredients under their own ids here, also when no recipe comes with them', async () => {
  await addHome({ ingredientId: 'milk' }, { amount: { quantity: 1, unit: 'cup' } }, TODAY)
  await addHome({ ingredientId: 'zorb' }, { amount: { quantity: 2, unit: 'cup' } }, TODAY)
  const file = await save()
  await reset()
  await db.ingredients.put({ ...LIST[4]!, id: 'own-milk', aliases: ['zorb'] })
  await importLibrary(file)
  expect(await db.home.toArray()).toEqual([{ ingredientId: 'own-milk', amounts: [{ quantity: 3, unit: 'cup' }], added: TODAY }])
})

test('refuses a file whose food at home does not fit', async () => {
  await addHome({ ingredientId: 'milk' }, {}, TODAY)
  const change = (edit: (item: NonNullable<Library['home']>) => void) => save((library) => (edit(library.home!), library))
  await expect(change((home) => home.push(home[0]!))).rejects.toThrow('twice')
  await expect(change((home) => { home[0]!.ingredientId = 'gone' })).rejects.toThrow('not in the file')
  await expect(change((home) => { home[0]!.added = '2026-02-30' })).rejects.toThrow('not a meal planner library')
})

test('a database of the published version opens with all that is in it', async () => {
  const name = 'published'
  const old = new Dexie(name)
  old.version(1).stores({
    recipes: 'id', recipeImages: 'recipeId', ingredients: 'id', collections: 'id', plans: 'id',
    meals: 'id, date', purchases: 'id, week', typedItems: 'id, createdAt', choices: 'key',
  })
  old.version(2).stores({ ownAmounts: 'id, week' })
  const names = ['recipes', 'ingredients', 'collections', 'plans', 'meals', 'purchases', 'typedItems', 'choices', 'ownAmounts']
  await setOwnAmounts(WEEK, of('rice'), [{ quantity: 5, unit: 'cup' }])
  await setBought(WEEK, of('salt'), true)
  await addText('Bread')
  const content = await Promise.all(names.map((table) => db.table(table).toArray()))
  for (const [index, table] of names.entries()) await old.table(table).bulkAdd(content[index]!)
  // The old tab is still open. It has to let go.
  const now = new PlannerDb(name)
  expect(await Promise.all(names.map((table) => now.table(table).toArray()))).toEqual(content)
  expect(await now.home.count()).toBe(0)
  now.close()
  old.close()
})
