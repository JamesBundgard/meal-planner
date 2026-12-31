// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { db } from '../../data/db'
import { listMeals, putMeal, removeMeal } from '../../data/meals'
import { getRecipe, saveRecipe } from '../../data/recipes'
import { dinner, reset } from '../../data/testing'
import { addDays, toDay, weekFrom } from '../../domain/dates'
import { makeIngredient } from '../../domain/ingredient'
import { IngredientIndex, readEntries } from '../../domain/ingredientIndex'
import { openApp, type Screen } from '../testing'

let screen: Screen
const today = toDay(new Date())
const monday = weekFrom(undefined)

const open = async (path: string) => void (screen = await openApp(path))
const press = (text: string) => screen.press(text)
const expectServings = (text: string) => vi.waitFor(() => expect(screen.page.get('output').text()).toBe(text))

beforeEach(async () => {
  await reset()
  const rice = makeIngredient('Rice', new Set())
  await db.ingredients.put(rice)
  await saveRecipe({ name: 'Pilaf', collectionId: 'saved', servings: 4, servingsMax: 6, ingredients: readEntries('2 cups rice', new IngredientIndex([rice])), steps: [], link: '', notes: '', tags: [] }, 'pilaf')
  await putMeal({ date: today, slot: 'dinner' }, (await getRecipe('pilaf'))!)
})
afterEach(() => {
  screen.page.unmount()
  vi.unstubAllGlobals()
})

test('servings changed in the sheet of a meal reach the shopping list', async () => {
  await open('/week')
  await press('Pilaf')
  await press('More servings')
  await expectServings('5 servings')
  await press('More servings')
  await expectServings('6 servings')
  await press('Close')
  await press('Shopping')
  await screen.expectList(['Rice 3 cups'])
})

test('servings changed on the page of a recipe only change that page, also when a meal opened it', async () => {
  await open('/week')
  await press('Pilaf')
  await press('View recipe')
  // The sheet has the same buttons, so wait for the page.
  await expectServings('Serves 4–6')
  await press('More servings')
  await expectServings('Serves 5')
  expect(screen.page.text()).toContain('2½ cups rice')
  await press('Shopping')
  await screen.expectList(['Rice 2 cups'])
})

/** Takes the dinner of today away, for tests that fill the week themselves. */
const emptyWeek = async () => Promise.all((await listMeals(monday)).map(({ id }) => removeMeal(id)))

test('adding, moving and removing a meal changes the week and the shopping list', async () => {
  await emptyWeek()
  await open('/week')
  await press('Add lunch on Monday')
  await press('Pilaf')
  await screen.expectDay(0, ['lunch, serves 4 Pilaf'])
  await press('Add dinner on Tuesday')
  await screen.page.get('dialog input').setValue('Leftovers')
  await press('Add “Leftovers” without a recipe')
  await screen.expectDay(1, ['dinner Leftovers'])
  await press('Shopping')
  await screen.expectList(['Rice 2 cups'])

  await press('Week')
  await press('Pilaf')
  await screen.page.get('dialog select').setValue(`${addDays(monday, 1)}:dinner`)
  await screen.expectDay(0, ['lunch Leftovers'])
  await screen.expectDay(1, ['dinner, serves 4 Pilaf'])
  await press('Shopping')
  await screen.expectList(['Rice 2 cups'])

  await press('Week')
  await press('Pilaf')
  await press('Remove')
  await screen.expectDay(1, [])
  await press('Shopping')
  await screen.expectList([])
})

test('a plan replaces the meals of the week only after a yes', async () => {
  await emptyWeek()
  await putMeal({ date: monday, slot: 'dinner' }, 'Pizza')
  await putMeal({ date: monday, slot: 'other' }, 'Cake')
  await putMeal({ date: addDays(monday, 1), slot: 'dinner' }, 'Curry')
  await db.plans.put({ id: 'easy', collectionId: 'saved', name: 'Easy days', overview: '', meals: [dinner(0, 'pilaf', { servings: 8 }), { kind: 'text', day: 0, slot: 'other', title: 'Fruit' }] })
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValue(true)
  vi.stubGlobal('confirm', confirm)
  await open('/week')
  await press('Use plan')
  await press('Saved')
  await press('Easy days')
  await press('Use for the week of')
  await vi.waitFor(() => expect(confirm).toHaveBeenCalledWith('Replace these meals of the week? Pizza'))
  await press('Week')
  await screen.expectDay(0, ['dinner Pizza', 'other Cake'])

  await press('Use plan')
  await press('Saved')
  await press('Easy days')
  await press('Use for the week of')
  await screen.expectDay(0, ['dinner, serves 8 Pilaf', 'other Cake', 'other Fruit'])
  await screen.expectDay(1, ['dinner Curry'])
  await press('Shopping')
  await screen.expectList(['Rice 4 cups'])
})

test('a week saved as a plan fills another week', async () => {
  await emptyWeek()
  await putMeal({ date: addDays(monday, 2), slot: 'dinner' }, (await getRecipe('pilaf'))!)
  await putMeal({ date: addDays(monday, 2), slot: 'other' }, 'Cake')
  await open('/week')
  await press('Pilaf')
  await press('More servings')
  await expectServings('5 servings')
  await press('More servings')
  await expectServings('6 servings')
  await press('Close')
  await press('Save week as plan')
  await screen.page.get('dialog input').setValue('Easy days')
  await screen.page.get('dialog form').trigger('submit')
  await vi.waitFor(() => expect(screen.page.get('[role=status]').text()).toContain('“Easy days”'))

  await press('Next week')
  await vi.waitFor(() => expect(screen.page.get('h1').text()).toBe('Next week'))
  await screen.expectDay(2, [])
  await press('Use plan')
  await press('Saved')
  await press('Easy days')
  await press('Use for the week of')
  await vi.waitFor(() => expect(screen.page.get('h1').text()).toBe('Next week'))
  await screen.expectDay(2, ['dinner, serves 6 Pilaf', 'other Cake'])
  await press('Shopping')
  await screen.expectList(['Rice 3 cups', 'Rice 3 cups'])
})

test('an empty app says how to begin, until there is something in it', async () => {
  await reset()
  await open('/week')
  await vi.waitFor(() => expect(screen.page.get('aside').text()).toContain('Start with your recipes'))
  await press('Add lunch on Monday')
  await screen.page.get('dialog input').setValue('Leftovers')
  await press('Add “Leftovers” without a recipe')
  await screen.expectDay(0, ['lunch Leftovers'])
  await vi.waitFor(() => expect(screen.page.find('aside').exists()).toBe(false))
  await screen.page.unmount()

  await reset()
  await open('/week')
  await press('Import recipes')
  await vi.waitFor(() => expect(screen.page.get('h1').text()).toBe('Recipes'))
  await vi.waitFor(() => expect(screen.page.find('input[type=file]').exists()).toBe(true))
})
