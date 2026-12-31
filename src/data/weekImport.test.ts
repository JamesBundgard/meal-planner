import 'fake-indexeddb/auto'
import { beforeEach, expect, test, vi } from 'vitest'
import { makeIngredient } from '../domain/ingredient'
import { IngredientIndex, readEntries } from '../domain/ingredientIndex'
import { typedKey, type ItemKey } from '../domain/itemKey'
import { parseLibrary, type Library } from '../domain/libraryFile'
import { titleOf, type Place } from '../domain/meal'
import type { ImportOptions, ImportResult } from '../domain/planImport'
import type { Decision } from '../domain/recipeImport'
import { UserError } from '../domain/userError'
import type { WeekConflict } from '../domain/weekImport'
import { db } from './db'
import { exportCollection, exportEverything, exportPlan, exportRecipe, toBlob } from './exportLibrary'
import { importLibrary } from './importLibrary'
import { listMeals, moveMeal, putMeal, setMealServings } from './meals'
import { saveRecipe } from './recipes'
import { addTyped, checkTyped, listTyped, listWeeks, setBought, setSection, setStaple, takeOff } from './shopping'
import { dinner, reset } from './testing'

const PAST = '2026-12-14'
const WEEK = '2026-12-28'
const NEXT = '2027-01-04'
const at = (date: string, slot: Place['slot'] = 'dinner'): Place => ({ date, slot })

const LIST = ['Onions', 'Ground beef', 'Salt', 'Chickpeas'].map((name) => makeIngredient(name, new Set()))
const index = new IngredientIndex(LIST)
const entries = (lines: string[]) => lines.flatMap((line) => readEntries(line, index))
const recipe = (name: string, lines: string[]) => ({ name, collectionId: 'saved', servings: 4, ingredients: entries(lines), steps: [], link: '', notes: '', tags: [] })

const all = async () => Object.fromEntries(await Promise.all(db.tables.map(async (table) => [table.name, await table.toArray()])))
const get = async (id: string) => (await db.recipes.get(id))!
const lists = async () => (await listWeeks(PAST)).map(({ week, removed, items }) => [week, removed, items.map(({ name, isChecked, key, amounts }) => [name, isChecked, key, amounts])])
const isTicked = async (week: string, name: string) => (await listWeeks(PAST)).find((group) => group.week === week)!.items.find((item) => item.name === name)!.isChecked
const of = (id: string): ItemKey => ({ kind: 'ingredient', id })
const titles = async (week: string) => (await listMeals(week)).map(titleOf)
const mondayId = async () => (await listMeals(WEEK)).find(({ slot }) => slot === 'dinner')!.id

/** What is stored, through the text of a file. */
const save = async (change = (library: Library) => library): Promise<Library> => {
  const text = await toBlob((await exportEverything())!.library).text()
  return parseLibrary(JSON.stringify(change(JSON.parse(text))))
}
const run = async (file: Library, options?: ImportOptions) => {
  const result = await importLibrary(file, options)
  if (!('added' in result)) throw new Error(`Asks: ${JSON.stringify(result)}`)
  return result
}
const NOTHING: Partial<ImportResult> = { added: [], overwritten: [], recipesAdded: 0, recipesUpdated: 0, kept: [], weeksAdded: [], weeksReplaced: [], weeksKept: [], itemsAdded: 0 }

beforeEach(async () => {
  vi.useRealTimers()
  await reset()
  await db.ingredients.bulkPut(LIST)
  await saveRecipe(recipe('Chili', ['2 onions', '1 pound ground beef', '1 teaspoon salt', '3 zorbs']), 'chili')
  await saveRecipe(recipe('Hummus', ['1 cup chickpeas', '1 teaspoon salt']), 'hummus')
  await db.plans.put({ id: 'p', collectionId: 'saved', name: 'Plan', overview: '', meals: [dinner(0, 'chili')] })
  await putMeal(at(PAST), await get('chili'))
  await setBought(PAST, of('ground-beef'), true)
  await putMeal(at(WEEK), await get('chili'))
  await putMeal(at(WEEK, 'other'), 'fruit')
  await putMeal(at(WEEK, 'other'), await get('hummus'), 2)
  await putMeal(at(NEXT, 'lunch'), 'leftovers')
  await addTyped('Paper towels')
  await addTyped('Milk')
  await addTyped('Milk')
  await setBought(WEEK, of('ground-beef'), true)
  await setStaple(typedKey('3 zorbs'), true)
  await setSection(typedKey('3 zorbs'), 'frozen')
  await checkTyped((await listTyped()).find(({ text }) => text === 'Paper towels')!.id, true)
  // More beef than was bought: the tick waits.
  await setMealServings(await mondayId(), 6)
  await takeOff(WEEK, of('onions'))
})

test('everything comes back in an empty app', async () => {
  const [before, list] = [await all(), await lists()]
  expect(before.purchases).toHaveLength(3)
  expect(await isTicked(WEEK, 'Ground beef')).toBe(false)
  const file = await save()
  await reset()
  expect(await run(file)).toMatchObject({ weeksAdded: [PAST, WEEK, NEXT], itemsAdded: 3, recipesAdded: 2 })
  expect({ ...(await all()), plans: [] }).toEqual({ ...before, plans: [] })
  expect(await lists()).toEqual(list)
  // The tick comes back when no more is needed than was bought.
  await setMealServings(await mondayId(), 4)
  expect(await isTicked(WEEK, 'Ground beef')).toBe(true)
})

test('importing it straight back asks nothing and changes nothing', async () => {
  const file = await save()
  await run(file)
  const before = await all()
  expect(await run(file)).toMatchObject(NOTHING)
  expect(await all()).toEqual(before)
})

test('files without weeks leave weeks and lists alone', async () => {
  const before = await all()
  const file = await save(({ weeks: _, typedItems: _items, choices: _choices, ...library }) => library)
  expect(await run(file)).toMatchObject(NOTHING)
  const after = await all()
  for (const name of ['meals', 'purchases', 'typedItems', 'choices']) expect(after[name]).toEqual(before[name])
  for (const part of [await exportCollection('saved'), await exportPlan('p'), await exportRecipe('chili')]) {
    expect(part!.library).not.toHaveProperty('weeks')
    expect(part!.library).not.toHaveProperty('typedItems')
  }
})

test('asks about weeks that differ, and replaces their meals and ticks together', async () => {
  const file = await save()
  const wanted = await lists()
  await putMeal(at(WEEK), await get('hummus'))
  await setBought(WEEK, of('chickpeas'), true)
  await db.meals.where('date').equals(NEXT).delete()
  await putMeal(at('2027-01-11'), 'own')
  const before = await all()

  const question = await importLibrary(file)
  expect(question).toEqual({ weekConflicts: [{ start: WEEK, own: { meals: 3, ticked: 1 }, file: { meals: 3, ticked: 1 } }] })
  expect(await all()).toEqual(before)

  expect(await run(file, { weekDecision: 'keep' })).toMatchObject({ weeksAdded: [NEXT], weeksReplaced: [], weeksKept: [WEEK] })
  expect(await titles(WEEK)).toEqual(['Hummus', 'fruit', 'Hummus'])
  expect(await isTicked(WEEK, 'Chickpeas')).toBe(true)

  // Only weeks that were seen are replaced.
  await expect(run(file, { weekDecision: [] })).rejects.toThrow('Asks')
  expect(await run(file, { weekDecision: (question as { weekConflicts: WeekConflict[] }).weekConflicts })).toMatchObject({ weeksReplaced: [WEEK] })
  expect(await lists()).toEqual(wanted)
  expect(await titles('2027-01-11')).toEqual(['own'])
})

test('new recipes can come in while the own week stays', async () => {
  const file = await save((library) => {
    library.recipes[0]!.notes = 'Changed'
    library.recipes.push({ ...library.recipes[1]!, id: 'pie', name: 'Pie' })
    return library
  })
  await putMeal(at(WEEK), 'pizza')
  const answer = await importLibrary(file)
  // Weeks come second.
  expect(answer).toMatchObject({ conflicts: { plans: [{ id: 'p' }], canKeep: true } })
  const { conflicts } = answer as { conflicts: Exclude<Decision, 'keep'> }
  expect(await importLibrary(file, { decision: conflicts })).toMatchObject({ weekConflicts: [{ start: WEEK }] })
  expect(await db.recipes.count()).toBe(2)
  expect(await run(file, { decision: conflicts, weekDecision: 'keep' })).toMatchObject({ overwritten: ['Plan'], recipesAdded: 1, weeksKept: [WEEK] })
  expect((await get('chili')).notes).toBe('Changed')
  expect((await titles(WEEK))[0]).toBe('pizza')
})

test('weeks follow recipes and ingredients that are called something else here', async () => {
  const file = await save()
  const wanted = (await lists()).map(([week, removed, items]) => [week, removed, (items as unknown[][]).map(([, checked, , amounts]) => [checked, amounts])])
  await reset()
  // The same ingredient under another id, another recipe with the same name, and the same recipe with another name.
  await db.ingredients.bulkPut([{ ...LIST[1]!, id: 'beef', aliases: ['mince'] }, LIST[2]!, LIST[3]!])
  await saveRecipe(recipe('Chili', ['1 can chili']), 'mine')
  await saveRecipe({ ...recipe('My hummus', ['1 cup chickpeas', '1 teaspoon salt']), notes: 'Mine' }, 'hummus')
  await db.plans.put({ id: 'x', collectionId: 'saved', name: 'Own', overview: '', meals: [dinner(0, 'mine'), dinner(1, 'hummus')] })
  let result = await importLibrary(file)
  if ('conflicts' in result) result = await importLibrary(file, { decision: 'keep' })
  expect(result).toMatchObject({ weeksAdded: [PAST, WEEK, NEXT] })
  const after = await lists()
  expect(after.map(([week, removed, items]) => [week, removed, (items as unknown[][]).map(([, checked, , amounts]) => [checked, amounts])])).toEqual(wanted)
  expect(JSON.stringify(after)).toContain('"beef"')
  const [chili, , hummus] = await listMeals(WEEK)
  expect(hummus).toMatchObject({ name: 'My hummus', recipeId: 'hummus', servings: 2 })
  expect(chili).toMatchObject({ name: 'Chili (Plan)', recipeId: 'chili' })
  expect((await get('chili')).ingredients).toHaveLength(4)
})

test('a week brings the recipe that it needs when its plan is left out', async () => {
  const file = await save((library) => {
    // The plan of the file uses a recipe that is not here, and so does a week.
    library.plans[0]!.meals = [dinner(0, 'hummus')]
    return library
  })
  await db.recipes.delete('hummus')
  await db.meals.clear()
  await db.purchases.clear()
  expect(await importLibrary(file)).toMatchObject({ conflicts: { plans: [{ id: 'p' }] } })
  expect(await run(file, { decision: 'keep' })).toMatchObject({ kept: ['Plan'], weeksAdded: [PAST, WEEK, NEXT], recipesAdded: 1 })
  expect((await get('hummus')).name).toBe('Hummus')
  expect((await lists())[1]![1]).toBe(1)
  expect(JSON.stringify(await lists())).not.toContain('missing')
})

test('two ingredients of a file that are one here give one item, bought only if both were', async () => {
  await setBought(WEEK, of('chickpeas'), true)
  const one = await save()
  await setBought(WEEK, of('salt'), true)
  const both = await save()
  for (const [file, isBought] of [[one, false], [both, true]] as const) {
    await reset()
    await db.ingredients.put({ ...LIST[2]!, id: 'spice', name: 'Salt', aliases: ['chickpeas'], isStaple: false })
    await run(file)
    const items = (await listWeeks(WEEK))[0]!.items.filter(({ name }) => name === 'Salt')
    expect(items).toMatchObject([{ key: of('spice'), isChecked: isBought }])
  }
})

test('typed items are joined without doubles, with the own ticks and choices', async () => {
  const file = await save()
  await db.typedItems.clear()
  await addTyped('paper  Towels')
  await addTyped('Milk')
  await addTyped('Soap')
  await setStaple(typedKey('3 zorbs'), false)
  expect(await run(file)).toMatchObject({ itemsAdded: 1 })
  expect((await listTyped()).map(({ text, checked }) => [text, checked]).sort()).toEqual([['Milk', false], ['Milk', false], ['Soap', false], ['paper  Towels', false]])
  expect(await db.choices.toArray()).toMatchObject([{ isStaple: false, section: 'frozen' }])
  expect(await run(file)).toMatchObject({ itemsAdded: 0 })
})

test('a meal that moved to another week is not taken from it', async () => {
  const file = await save()
  const fruit = (await listMeals(WEEK)).find((meal) => titleOf(meal) === 'fruit')!
  await moveMeal(fruit.id, at('2027-01-11', 'other'))
  const { weekConflicts } = (await importLibrary(file)) as { weekConflicts: WeekConflict[] }
  await run(file, { weekDecision: weekConflicts })
  expect(await titles('2027-01-11')).toEqual(['fruit'])
  expect(await titles(WEEK)).toEqual(['Chili', 'fruit', 'Hummus'])
})

test('a failed import changes nothing', async () => {
  const file = await save()
  await reset()
  await addTyped('Own')
  const before = await all()
  const failing = vi.spyOn(db.choices, 'bulkPut').mockRejectedValue(new Error('Full'))
  await expect(importLibrary(file)).rejects.toThrow('Full')
  failing.mockRestore()
  expect(await all()).toEqual(before)
})

test('refuses weeks that do not fit', async () => {
  const change = (edit: (library: Required<Library>) => void) => save((library) => (edit(library as Required<Library>), library))
  for (const edit of [
    (library: Required<Library>) => { library.weeks[0]!.start = '2026-12-15' },
    (library: Required<Library>) => { library.weeks[0]!.meals[0]!.date = '2027-02-01' },
    (library: Required<Library>) => { library.weeks[0]!.meals.push({ ...library.weeks[0]!.meals[0]!, id: 'x' }) },
    (library: Required<Library>) => { library.weeks[0]!.purchases.push(library.weeks[0]!.purchases[0]!) },
    (library: Required<Library>) => { library.weeks.push(library.weeks[0]!) },
    (library: Required<Library>) => { library.typedItems[0]!.text = '' },
    (library: Required<Library>) => { library.choices[0]!.section = 'moon' as never },
  ]) await expect(change(edit)).rejects.toThrow(UserError)
})
