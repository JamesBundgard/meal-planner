import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { titleOf } from '../domain/meal'
import type { Plan } from '../domain/plan'
import { db } from './db'
import { listMeals, moveMeal, putMeal, removeMeal, replaceMeal, setMealServings, writeMeals } from './meals'
import { applyPlan, mealsReplacedBy, saveWeekAsPlan } from './plans'
import { deleteRecipe, saveRecipe } from './recipes'
import { dinner, reset } from './testing'

const WEEK = '2026-12-28'
const monday = { date: WEEK, slot: 'dinner' } as const
const tuesday = { date: '2026-12-29', slot: 'dinner' } as const

beforeEach(async () => {
  await reset()
  for (const [id, servings] of [['chili', 4], ['tacos', 6]] as const) {
    await saveRecipe({ name: id, collectionId: 'saved', servings, ingredients: [], steps: [], link: '', notes: '', tags: [] }, id)
  }
})

const titles = async () => Object.fromEntries((await listMeals(WEEK)).map((meal) => [`${meal.date}:${meal.slot}`, titleOf(meal)]))
const idAt = async (place: string) => (await listMeals(WEEK)).find(({ date, slot }) => `${date}:${slot}` === place)!.id

test('moves a meal to an empty place and keeps its id and servings', async () => {
  await putMeal(monday, (await db.recipes.get('chili'))!)
  const id = await idAt('2026-12-28:dinner')
  await setMealServings(await idAt('2026-12-28:dinner'), 2)
  await moveMeal(await idAt('2026-12-28:dinner'), tuesday)
  expect(await listMeals(WEEK)).toEqual([
    { id, ...tuesday, kind: 'recipe', name: 'chili', recipeId: 'chili', servings: 2 },
  ])
})

test('swaps meals when the place is taken', async () => {
  await putMeal(monday, 'leftovers')
  await putMeal(tuesday, 'eating out')
  await moveMeal(await idAt('2026-12-28:dinner'), tuesday)
  expect(await titles()).toEqual({ '2026-12-28:dinner': 'eating out', '2026-12-29:dinner': 'leftovers' })
  await moveMeal(await idAt('2026-12-28:dinner'), monday)
  expect(Object.keys(await titles())).toHaveLength(2)
})

test('lists only the chosen week', async () => {
  for (const date of ['2026-12-27', '2026-12-28', '2027-01-03', '2027-01-04']) {
    await putMeal({ date, slot: 'lunch' }, 'soup')
  }
  expect((await listMeals(WEEK)).map((meal) => meal.date)).toEqual(['2026-12-28', '2027-01-03'])
})

test('a plan fills its places and leaves the rest', async () => {
  const plan: Plan = {
    id: 'p', collectionId: 'saved', name: 'P', overview: '',
    meals: [
      dinner(0, 'chili'),
      dinner(1, 'tacos'),
      dinner(2, 'deleted'),
    ],
  }
  await putMeal(monday, 'leftovers')
  await putMeal({ date: WEEK, slot: 'lunch' }, 'soup')
  expect((await mealsReplacedBy(plan, WEEK)).map(titleOf)).toEqual(['leftovers'])
  await applyPlan(plan, WEEK)
  expect(await titles()).toEqual({
    '2026-12-28:lunch': 'soup',
    '2026-12-28:dinner': 'chili',
    '2026-12-29:dinner': 'tacos',
  })
})

test('a saved week can be applied to another week', async () => {
  await putMeal(monday, (await db.recipes.get('chili'))!)
  await setMealServings(await idAt('2026-12-28:dinner'), 2)
  await putMeal({ date: '2027-01-03', slot: 'lunch' }, 'leftovers')
  expect(await saveWeekAsPlan(WEEK, { name: ' Our  week ', overview: '' })).toBe(true)
  // Later changes to the week do not reach the plan.
  await setMealServings(await idAt('2026-12-28:dinner'), 8)
  const [plan] = await db.plans.toArray()
  expect(plan!.name).toBe('Our week')
  await applyPlan(plan!, '2027-01-04')
  expect((await listMeals('2027-01-04')).map(({ id: _, ...meal }) => meal)).toEqual([
    { kind: 'recipe', date: '2027-01-04', slot: 'dinner', name: 'chili', recipeId: 'chili', servings: 2 },
    { kind: 'text', date: '2027-01-10', slot: 'lunch', title: 'leftovers' },
  ])
})

test('saving under a taken name asks first and then keeps the id', async () => {
  await putMeal(monday, 'soup')
  await saveWeekAsPlan(WEEK, { name: 'Our week', overview: 'First' })
  const [first] = await db.plans.toArray()
  await putMeal(monday, 'stew')
  expect(await saveWeekAsPlan(WEEK, { name: 'our week', overview: '' })).toBe(false)
  expect(await db.plans.toArray()).toEqual([first])
  expect(await saveWeekAsPlan(WEEK, { name: 'our week', overview: '', overwrite: true })).toBe(true)
  expect(await db.plans.toArray()).toEqual([
    { id: first!.id, collectionId: 'saved', name: 'our week', overview: '', meals: [{ kind: 'text', day: 0, slot: 'dinner', title: 'stew' }] },
  ])
})

test('a name in another collection is not taken', async () => {
  await db.collections.put({ id: 'book', name: 'Book' })
  await db.plans.put({ id: 'p', collectionId: 'book', name: 'Our week', overview: '', meals: [] })
  await putMeal(monday, 'soup')
  expect(await saveWeekAsPlan(WEEK, { name: 'Our week', overview: '' })).toBe(true)
  expect(await db.plans.count()).toBe(2)
})

const other = { date: WEEK, slot: 'other' } as const
const others = async (start = WEEK) => (await listMeals(start)).filter(({ slot }) => slot === 'other').map((meal) => [meal.date.slice(-2), titleOf(meal), meal.kind === 'recipe' ? meal.servings : undefined])

test('other meals add up on a day, in order, each with its own servings', async () => {
  const chili = (await db.recipes.get('chili'))!
  await putMeal(other, 'pie')
  await putMeal(other, chili)
  await putMeal(other, chili)
  await putMeal(monday, 'soup')
  const [, , second, third] = await listMeals(WEEK)
  await setMealServings(third!.id, 1)
  expect(await others()).toEqual([['28', 'pie', undefined], ['28', 'chili', 4], ['28', 'chili', 1]])
  await removeMeal(second!.id)
  expect(await others()).toEqual([['28', 'pie', undefined], ['28', 'chili', 1]])
})

test('a meal moves to and from the other meals', async () => {
  for (const title of ['pie', 'rice', 'salad']) await putMeal(other, title)
  await putMeal(monday, 'soup')
  const [, , rice] = await listMeals(WEEK)
  // The place is taken, so they swap.
  await moveMeal(rice!.id, monday)
  expect(await others()).toEqual([['28', 'pie', undefined], ['28', 'soup', undefined], ['28', 'salad', undefined]])
  expect((await titles())['2026-12-28:dinner']).toBe('rice')
  // Other meals make room.
  await moveMeal(await idAt('2026-12-28:dinner'), other)
  expect((await others()).map(([, title]) => title)).toEqual(['pie', 'soup', 'salad', 'rice'])
  const pie = (await listMeals(WEEK))[0]!
  await moveMeal(pie.id, tuesday)
  // It keeps its id and has no order any more.
  expect(await db.meals.get(pie.id)).toEqual({ id: pie.id, ...tuesday, kind: 'text', title: 'pie' })
  await moveMeal(await idAt('2026-12-29:dinner'), { date: '2026-12-29', slot: 'other' })
  expect((await others()).map(([day, title]) => `${day}${title}`)).toEqual(['28soup', '28salad', '28rice', '29pie'])
})

test('a plan keeps other meals and adds them to a week, but not twice', async () => {
  for (const what of ['pie', (await db.recipes.get('chili'))!, 'pie']) await putMeal(other, what)
  await saveWeekAsPlan(WEEK, { name: 'P', overview: '' })
  const [plan] = await db.plans.toArray()
  expect(plan!.meals).toEqual([
    { kind: 'text', day: 0, slot: 'other', title: 'pie' },
    dinner(0, 'chili', { slot: 'other', servings: 4 }),
    { kind: 'text', day: 0, slot: 'other', title: 'pie' },
  ])
  await putMeal({ date: '2027-01-04', slot: 'other' }, 'salad')
  expect(await mealsReplacedBy(plan!, '2027-01-04')).toEqual([])
  for (let times = 0; times < 2; times++) {
    await applyPlan(plan!, '2027-01-04')
    expect((await others('2027-01-04')).map(([, title]) => title)).toEqual(['salad', 'pie', 'chili', 'pie'])
  }
})

test('a week shows the present name of a recipe, and the last one after it is deleted', async () => {
  const recipe = { name: 'Old', collectionId: 'saved', servings: 4, ingredients: [], steps: [], link: '', notes: '', tags: [] }
  await saveRecipe(recipe, 'renamed')
  await putMeal({ date: '2026-12-28', slot: 'dinner' }, (await db.recipes.get('renamed'))!)
  await saveRecipe({ ...recipe, name: 'New' }, 'renamed')
  expect((await listMeals('2026-12-28')).map(titleOf)).toContain('New')
  await deleteRecipe('renamed')
  expect((await listMeals('2026-12-28')).map(titleOf)).toContain('New')
})

test('a day can’t have two dinners', async () => {
  await putMeal(monday, 'soup')
  const twice = db.transaction('rw', db.meals, () => writeMeals({ put: [{ id: 'x', ...monday, kind: 'text', title: 'stew' }], remove: [] }))
  await expect(twice).rejects.toThrow('already has a dinner')
  expect(await titles()).toEqual({ '2026-12-28:dinner': 'soup' })
})

test('a plan names a recipe that was deleted, and uses present servings when it says none', async () => {
  await db.plans.put({ id: 'p', collectionId: 'saved', name: 'P', overview: '', meals: [dinner(0, 'chili'), dinner(1, 'tacos')] })
  await db.recipes.update('chili', { name: 'Bean chili', servings: 5 })
  await deleteRecipe('tacos')
  await applyPlan((await db.plans.get('p'))!, WEEK)
  expect(await listMeals(WEEK)).toMatchObject([{ name: 'Bean chili', servings: 5 }])
  await deleteRecipe('chili')
  expect((await db.plans.get('p'))!.meals.map(titleOf)).toEqual(['Bean chili', 'tacos'])
})

test('replaces a meal where it is now, but not one that was changed or removed', async () => {
  const [chili, tacos] = [(await db.recipes.get('chili'))!, (await db.recipes.get('tacos'))!]
  const other = { date: WEEK, slot: 'other' } as const
  const meal = (await putMeal(other, chili))!
  await putMeal(other, 'Cake')
  const next = await replaceMeal(meal, tacos)
  expect((await listMeals(WEEK)).map(titleOf)).toEqual(['tacos', 'Cake'])
  expect(next).toEqual({ ...meal, recipeId: 'tacos', name: 'tacos', servings: 6 })

  await moveMeal(meal.id, tuesday)
  expect(await replaceMeal(next!, chili)).toMatchObject({ ...tuesday, id: meal.id, servings: 4 })
  await setMealServings(meal.id, 2)
  expect(await replaceMeal({ ...meal, ...tuesday }, tacos)).toBeUndefined()
  expect(await titles()).toEqual({ [`${WEEK}:other`]: 'Cake', '2026-12-29:dinner': 'chili' })
  await removeMeal(meal.id)
  expect(await replaceMeal({ ...meal, servings: 2 } as typeof meal, tacos)).toBeUndefined()
  expect(await db.meals.count()).toBe(1)
})
