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
import { titleOf } from '../../domain/meal'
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
  vi.restoreAllMocks()
})

test('servings changed in the sheet of a meal reach the shopping list', async () => {
  await open('/week')
  await press('Change Pilaf')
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
  await screen.expectDay(0, ['Pilaf, lunch, serves 4'])
  await press('Add dinner on Tuesday')
  await screen.page.get('dialog input').setValue('Leftovers')
  await press('Add “Leftovers” without a recipe')
  await screen.expectDay(1, ['Leftovers, dinner'])
  await press('Shopping')
  await screen.expectList(['Rice 2 cups'])

  await press('Week')
  await press('Change Pilaf')
  await press('Tuesday dinner, swaps with Leftovers')
  await screen.expectDay(0, ['Leftovers, lunch'])
  await screen.expectDay(1, ['Pilaf, dinner, serves 4'])
  await press('Shopping')
  await screen.expectList(['Rice 2 cups'])

  await press('Week')
  await press('Change Pilaf')
  await press('Remove Pilaf')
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
  await press('Plans')
  await press('Saved')
  await press('Use Easy days')
  await vi.waitFor(() => expect(confirm).toHaveBeenCalledWith('Replace these meals of the week? Pizza'))
  await press('Week')
  await screen.expectDay(0, ['Pizza, dinner', 'Cake, other'])

  // The card itself shows the plan first.
  await press('Plans')
  await press('Saved')
  await press('Easy days')
  await press('Use for the week of')
  await screen.expectDay(0, ['Pilaf, dinner, serves 8', 'Cake, other', 'Fruit, other'])
  await screen.expectDay(1, ['Curry, dinner'])
  await press('Shopping')
  await screen.expectList(['Rice 4 cups'])
})

test('the dice uses a random plan out of all collections for the week that the page is for', async () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.99)
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValue(true)
  vi.stubGlobal('confirm', confirm)
  const dice = () => screen.page.get<HTMLButtonElement>('[aria-label="Use a random plan"]').element
  const next = addDays(monday, 7)
  await putMeal({ date: next, slot: 'dinner' }, 'Pizza')
  await open('/week')
  await press('Next week')
  await vi.waitFor(() => expect(screen.page.get('h1').text()).toBe('Next week'))
  await press('Plans')
  await vi.waitFor(() => expect(screen.page.get('main').text()).toContain('No plans yet'))
  expect(dice().disabled).toBe(true)

  await db.collections.put({ id: 'zz', name: 'Zz Book' })
  const plan = { overview: '', collectionId: 'saved' }
  await db.plans.bulkPut([
    { ...plan, id: 'a', name: 'Easy days', meals: [dinner(0, 'pilaf', { servings: 8 })] },
    { ...plan, id: 'b', name: 'Lazy days', collectionId: 'zz', meals: [{ kind: 'text', day: 0, slot: 'dinner', title: 'Takeout' }] },
    // Neither of these would put anything in the week.
    { ...plan, id: 'c', name: 'Zero', collectionId: 'zz', meals: [] },
    { ...plan, id: 'd', name: 'Zilch', collectionId: 'zz', meals: [dinner(0, 'deleted')] },
  ])
  await vi.waitFor(() => expect(dice().disabled).toBe(false))
  await press('Use a random plan')
  await vi.waitFor(() => expect(confirm).toHaveBeenCalledWith('Use “Lazy days” and replace these meals of the week? Pizza'))
  await vi.waitFor(async () => expect(await listMeals(next)).toMatchObject([{ title: 'Pizza' }]))
  expect(screen.page.find('.toast').exists()).toBe(false)

  random.mockReturnValue(0)
  await press('Use a random plan')
  await vi.waitFor(() => expect(confirm).toHaveBeenLastCalledWith('Use “Easy days” and replace these meals of the week? Pizza'))
  await vi.waitFor(() => expect(screen.page.get('h1').text()).toBe('Next week'))
  await screen.expectDay(0, ['Pilaf, dinner, serves 8'])
  expect(screen.page.get('.toast.done').text()).toBe('Used the plan “Easy days”.')
})

test('a week saved as a plan fills another week', async () => {
  await emptyWeek()
  await putMeal({ date: addDays(monday, 2), slot: 'dinner' }, (await getRecipe('pilaf'))!)
  await putMeal({ date: addDays(monday, 2), slot: 'other' }, 'Cake')
  await open('/week')
  await press('Change Pilaf')
  await press('More servings')
  await expectServings('5 servings')
  await press('More servings')
  await expectServings('6 servings')
  await press('Close')
  await press('Save week as plan')
  await screen.page.get('dialog input').setValue('Easy days')
  await screen.page.get('dialog form').trigger('submit')
  await vi.waitFor(() => expect(screen.page.get('.toast.done').text()).toContain('“Easy days”'))

  await press('Next week')
  await vi.waitFor(() => expect(screen.page.get('h1').text()).toBe('Next week'))
  await screen.expectDay(2, [])
  await press('Plans')
  await press('Saved')
  await press('Use Easy days')
  await vi.waitFor(() => expect(screen.page.get('h1').text()).toBe('Next week'))
  await screen.expectDay(2, ['Pilaf, dinner, serves 6', 'Cake, other'])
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
  await screen.expectDay(0, ['Leftovers, lunch'])
  await vi.waitFor(() => expect(screen.page.find('aside').exists()).toBe(false))
  await screen.page.unmount()

  await reset()
  await open('/week')
  await press('Import recipes')
  await vi.waitFor(() => expect(screen.page.get('h1').text()).toBe('Recipes'))
  await vi.waitFor(() => expect(screen.page.findAll('main button, main a').map((button) => button.text())).toEqual(expect.arrayContaining(['Import files', 'New recipe'])))
})

test('a meal of a recipe opens the recipe for its servings, and typed text opens what can be changed', async () => {
  await emptyWeek()
  await putMeal({ date: monday, slot: 'dinner' }, (await getRecipe('pilaf'))!, 8)
  await putMeal({ date: monday, slot: 'other' }, 'Cake')
  await open('/week')
  await press('Pilaf')
  await expectServings('Serves 8')
  await press('Back')
  await press('Cake')
  await vi.waitFor(() => expect(screen.page.get('dialog h2').text()).toBe('Cake'))
  expect(screen.page.find('dialog output').exists()).toBe(false)
})

test('the map of the week swaps meals, and other meals make room', async () => {
  await emptyWeek()
  await putMeal({ date: monday, slot: 'dinner' }, 'Pizza')
  await putMeal({ date: monday, slot: 'other' }, 'Cake')
  await putMeal({ date: addDays(monday, 6), slot: 'lunch' }, 'Curry')
  await open('/week')
  await press('Change Pizza')
  await vi.waitFor(() => expect(screen.page.get('dialog [aria-current]').attributes('aria-label')).toBe('Monday dinner, where it is now'))
  await press('Sunday lunch, swaps with Curry')
  await screen.expectDay(0, ['Curry, dinner', 'Cake, other'])
  await screen.expectDay(6, ['Pizza, lunch'])
  await press('Change Pizza')
  await press('Monday other, next to Cake')
  await screen.expectDay(0, ['Curry, dinner', 'Cake, other', 'Pizza, other'])
  await screen.expectDay(6, [])
})

test('a meal can be dragged onto the icon of an empty place', async () => {
  await emptyWeek()
  await putMeal({ date: monday, slot: 'dinner' }, 'Pizza')
  await open('/week')
  await screen.expectDay(0, ['Pizza, dinner'])
  await screen.page.get('.meal').trigger('dragstart')
  const lunch = screen.page.get('[aria-label="Add lunch on Friday"]')
  await lunch.trigger('dragover')
  await lunch.trigger('drop')
  await screen.expectDay(4, ['Pizza, lunch'])
  await screen.expectDay(0, [])
})

test('an empty week can’t be saved as a plan', async () => {
  await emptyWeek()
  await open('/week')
  await vi.waitFor(() => expect(screen.page.findAll('.day')).toHaveLength(7))
  expect(screen.page.get('[aria-label="Save week as plan"]').attributes('disabled')).toBeDefined()
})

test('a recipe goes into a week from its own page, for the servings on screen', async () => {
  await emptyWeek()
  await putMeal({ date: addDays(monday, 7), slot: 'dinner' }, 'Pizza')
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValue(true)
  vi.stubGlobal('confirm', confirm)
  await open('/recipes/pilaf')
  await press('More servings')
  await press('Add Pilaf to a week')
  await press('Tuesday other')
  await vi.waitFor(() => expect(screen.page.get('.toast.done').text()).toContain('Added to Tuesday other'))
  expect(screen.page.find('dialog').exists()).toBe(false)

  await press('Add Pilaf to a week')
  await press('Next week')
  await press('Monday dinner, replaces Pizza')
  await vi.waitFor(() => expect(confirm).toHaveBeenCalledWith('Replace Pizza as the dinner on Monday?'))
  expect((await listMeals(addDays(monday, 7))).map(titleOf)).toEqual(['Pizza'])
  await press('Monday dinner, replaces Pizza')
  await vi.waitFor(() => expect(screen.page.find('dialog').exists()).toBe(false))

  await press('Week')
  await screen.expectDay(1, ['Pilaf, other, serves 5'])
  await press('Next week')
  await screen.expectDay(0, ['Pilaf, dinner, serves 5'])
  expect((await getRecipe('pilaf'))!.servings).toBe(4)
})

test('plans show once their collection is chosen, and stay there after a look at one of them', async () => {
  await db.plans.put({ id: 'easy', collectionId: 'saved', name: 'Easy days', overview: '', meals: [{ day: 0, slot: 'dinner', kind: 'text', title: 'Pizza' }] })
  await open('/week')
  await press('Plans')
  const fold = () => screen.page.find('main h2 button')
  await vi.waitFor(() => expect(fold().attributes('aria-expanded')).toBe('false'))
  expect(screen.page.get('main').text()).not.toContain('Easy days')
  await press('Saved')
  await press('Easy days')
  await press('Edit Easy days')
  await press('Close')
  await press('Back')
  await vi.waitFor(() => expect(fold().attributes('aria-expanded')).toBe('true'))
  expect(screen.page.get('main').text()).toContain('Easy days')

  await press('Saved')
  await vi.waitFor(() => expect(screen.page.get('main').text()).not.toContain('Easy days'))
  await press('Saved')
  await press('Back')
  await vi.waitFor(() => expect(screen.page.findAll('.day')).toHaveLength(7))
  await press('Plans')
  await vi.waitFor(() => expect(fold().attributes('aria-expanded')).toBe('false'))
})

test('a meal shows the calories of all its servings, and only where they are known', async () => {
  await emptyWeek()
  const { id: _id, ...pilaf } = (await getRecipe('pilaf'))!
  await saveRecipe({ ...pilaf, nutrition: { calories: 750 } }, 'pilaf')
  await saveRecipe({ ...pilaf, name: 'Jam', makes: 'Makes 1 jar', nutrition: { calories: 50 } }, 'jam')
  await saveRecipe({ ...pilaf, name: 'Toast' }, 'toast')
  await putMeal({ date: monday, slot: 'breakfast' }, (await getRecipe('toast'))!)
  await putMeal({ date: monday, slot: 'dinner' }, (await getRecipe('pilaf'))!)
  await putMeal({ date: monday, slot: 'other' }, (await getRecipe('jam'))!)
  await putMeal({ date: monday, slot: 'other' }, 'Cake')
  await open('/week')
  const others = ['Jam, other, serves 4', 'Cake, other']
  await screen.expectDay(0, ['Toast, breakfast, serves 4', `Pilaf, dinner, serves 4, ${(3000).toLocaleString()} cal in total`, ...others])
  await press('Change Pilaf')
  await press('More servings')
  await screen.expectDay(0, ['Toast, breakfast, serves 4', `Pilaf, dinner, serves 5, ${(3750).toLocaleString()} cal in total`, ...others])
  await press('Close')

  // The recipe's page starts with the meal's servings, and follows the ones chosen there.
  const expectCalories = (calories: number, servings: number) =>
    vi.waitFor(() => expect(screen.page.get('main .facts').text()).toContain(`${calories.toLocaleString()} cal in total for ${servings} servings`))
  await press('Pilaf')
  await expectServings('Serves 5')
  await expectCalories(3750, 5)
  await press('More servings')
  await expectCalories(4500, 6)
})

test('the dice plans a random recipe out of the filtered list', async () => {
  await emptyWeek()
  const { id: _id, ...pilaf } = (await getRecipe('pilaf'))!
  for (const [id, name] of [['stew', 'Stew'], ['tacos', 'Tacos']] as const) await saveRecipe({ ...pilaf, name, tags: ['Beef'], servings: 6 }, id)
  const random = vi.spyOn(Math, 'random')
  const dice = () => screen.page.get('dialog [aria-label="Pick a random recipe"]')
  await open('/week')
  // The first and the last of the list. Without the tag, the first would be Pilaf.
  for (const [value, day, name] of [[0, 'Tuesday', 'Stew'], [0.99, 'Wednesday', 'Tacos']] as const) {
    await press(`Add lunch on ${day}`)
    await press('Beef')
    random.mockReturnValue(value)
    await dice().trigger('click')
    await vi.waitFor(() => expect(screen.page.get('.toast.done').text()).toBe(`${day} lunch: ${name}`))
    expect(screen.page.find('dialog').exists()).toBe(false)
  }
  random.mockRestore()
  await screen.expectDay(1, ['Stew, lunch, serves 6'])
  await screen.expectDay(2, ['Tacos, lunch, serves 6'])

  await press('Add dinner on Friday')
  await vi.waitFor(() => expect(dice().attributes('disabled')).toBeUndefined())
  await screen.page.get('dialog input').setValue('Nothing like this')
  expect(dice().attributes('disabled')).toBeDefined()
})

/** Recipes with a tag, in an empty week, with Math.random in the test's hands. */
async function prepareRolls(names: string[]) {
  await emptyWeek()
  const { id: _id, ...pilaf } = (await getRecipe('pilaf'))!
  for (const name of names) await saveRecipe({ ...pilaf, name, tags: ['Beef'], servings: 6 }, name.toLowerCase())
  await open('/week')
  return vi.spyOn(Math, 'random').mockReturnValue(0)
}
async function roll(place: string) {
  await press(`Add ${place}`)
  await press('Beef')
  await press('Pick a random recipe')
}
const said = () => screen.page.find('.toast.done')
const expectSaid = (text: string) => vi.waitFor(() => expect(said().exists() && said().text()).toBe(text))
const again = () => screen.page.find('[aria-label="Pick another recipe"]')

test('the dice in the message swaps the same meal, within the same filters and never for the one just skipped', async () => {
  const random = await prepareRolls(['Stew', 'Tacos'])
  await putMeal({ date: monday, slot: 'other' }, 'Cake')
  await screen.expectDay(0, ['Cake, other'])
  await roll('other on Monday')
  await expectSaid('Monday other: Stew')
  await putMeal({ date: monday, slot: 'other' }, 'Fruit')
  for (const [value, name] of [[0, 'Tacos'], [0.99, 'Stew'], [0, 'Tacos']] as const) {
    random.mockReturnValue(value)
    // The second tap comes before the first one is done.
    await Promise.all([again().trigger('click'), again().trigger('click')])
    await expectSaid(`Monday other: ${name}`)
    await screen.expectDay(0, ['Cake, other', `${name}, other, serves 6`, 'Fruit, other'])
  }
  // It goes with the page that it is about.
  await press('Next week')
  await vi.waitFor(() => expect(said().exists()).toBe(false))
  random.mockRestore()
})

test('the dice in the message leaves a meal alone that was removed or changed', async () => {
  const random = await prepareRolls(['Stew', 'Tacos'])
  await roll('lunch on Monday')
  await expectSaid('Monday lunch: Stew')
  await press('Change Stew')
  await press('Remove Stew')
  await screen.expectDay(0, [])
  await again().trigger('click')
  await vi.waitFor(() => expect(said().exists()).toBe(false))
  await screen.expectDay(0, [])

  await roll('lunch on Monday')
  await press('Change Stew')
  await press('More servings')
  await screen.expectDay(0, ['Stew, lunch, serves 7'])
  await press('Close')
  await again().trigger('click')
  await vi.waitFor(() => expect(said().exists()).toBe(false))
  await screen.expectDay(0, ['Stew, lunch, serves 7'])
  random.mockRestore()
})

test('a failed swap says so and keeps the meal', async () => {
  const random = await prepareRolls(['Stew', 'Tacos'])
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await roll('lunch on Monday')
  await expectSaid('Monday lunch: Stew')
  const put = vi.spyOn(db.meals, 'put').mockRejectedValueOnce(new Error('full'))
  await again().trigger('click')
  await vi.waitFor(() => expect(screen.page.find('[role=alert]').exists() && screen.page.get('[role=alert]').text()).toContain('could not be saved'))
  await screen.expectDay(0, ['Stew, lunch, serves 6'])
  put.mockRestore()
  await again().trigger('click')
  await screen.expectDay(0, ['Tacos, lunch, serves 6'])
  random.mockRestore()
})

test('there is no dice in the message when only one recipe matches', async () => {
  const random = await prepareRolls(['Stew'])
  await roll('lunch on Monday')
  await expectSaid('Monday lunch: Stew')
  expect(again().exists()).toBe(false)
  random.mockRestore()
})
