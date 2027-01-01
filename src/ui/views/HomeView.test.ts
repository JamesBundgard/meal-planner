// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { db } from '../../data/db'
import { addHome } from '../../data/home'
import { putMeal } from '../../data/meals'
import { getRecipe, saveRecipe } from '../../data/recipes'
import { addItem, checkTyped, setBought } from '../../data/shopping'
import { reset } from '../../data/testing'
import { addDays, toDay, weekStart } from '../../domain/dates'
import { makeIngredient } from '../../domain/ingredient'
import { IngredientIndex, readEntries, readSubstitution } from '../../domain/ingredientIndex'
import { openApp, type Screen } from '../testing'

const today = toDay(new Date())
const LIST = ['Rice', 'Zorb', 'Salt', 'Leeks', 'Shallots', 'Milk'].map((name) => makeIngredient(name, new Set()))
let screen: Screen
const open = async (path: string) => (screen = await openApp(path))

async function addRecipe(name: string, lines: string[], tags: string[] = []) {
  const index = new IngredientIndex(LIST)
  const ingredients = lines.flatMap((line) => {
    const [text = '', swap] = line.split('|')
    return readEntries(text, index).map((entry) => ({ ...entry, substitutions: swap ? [readSubstitution(swap, index)] : [] }))
  })
  await saveRecipe({ name, collectionId: 'saved', servings: 4, steps: [], link: '', notes: '', tags, ingredients }, name.toLowerCase())
}

beforeEach(async () => {
  await reset()
  await db.ingredients.bulkPut(LIST)
})
afterEach(() => {
  vi.restoreAllMocks()
  screen.page.unmount()
})

const rows = () => screen.page.findAll('.opener').map((row) => [row.get('.name').text(), row.find('.amount').exists() ? row.get('.amount').text() : '', row.get('.date .spoken').text().split(' ')[0]].filter(Boolean).join(' '))
const expectRows = (expected: string[]) => vi.waitFor(() => expect(rows()).toEqual(expected))
const said = (text: string) => vi.waitFor(() => expect(screen.page.get('.toast.done').text()).toBe(text))
const field = (label: string, root = 'main') => screen.page.get(root).findAll('label').find((found) => found.text().startsWith(label))!.get<HTMLInputElement>('input, select')

test('food is added with and without an expiration date, and shows one date', async () => {
  const { page, press } = await open('/home')
  await vi.waitFor(() => expect(page.get('main').text()).toContain('Nothing here yet'))
  await press('Add food')
  await vi.waitFor(() => expect(page.find('dialog input').exists()).toBe(true))
  await page.get('dialog input').setValue('2 cups rice')
  await press('Rice')
  await press('Add')
  await said('Added Rice.')
  await expectRows(['Rice 2 cups Added'])

  await press('Add food')
  await page.get('dialog input').setValue('blorp')
  await press('Create “blorp”')
  await vi.waitFor(() => expect(page.get('dialog').text()).toContain('New ingredient'))
  await field('Expires', 'dialog').setValue(addDays(today, 2))
  await field('Store section', 'dialog').setValue('produce')
  await press('Add')
  await expectRows(['Blorp Expires', 'Rice 2 cups Added'])
  expect(page.findAll('main .group').map((title) => title.text())).toEqual(['Fruits and veggies', 'Dry goods'])
  expect(page.find('.date.soon').exists()).toBe(true)
  expect(await db.home.get('blorp')).toEqual({ ingredientId: 'blorp', amounts: [], added: today, expires: addDays(today, 2) })
})

test('adding what is there says so and replaces it, and an undo brings it back', async () => {
  await addHome({ ingredientId: 'rice' }, { amount: { quantity: 2, unit: 'cup' }, expires: addDays(today, 90) }, addDays(today, -9))
  const before = await db.home.toArray()
  const { page, press } = await open('/home')
  await press('Add food')
  await vi.waitFor(() => expect(page.find('dialog input').exists()).toBe(true))
  await page.get('dialog input').setValue('rice 1 bag')
  await press('Rice')
  await vi.waitFor(() => expect(page.get('dialog').text()).toContain('Already at home: 2 cups, expires'))
  await press('Replace')
  await said('Replaced Rice.')
  await expectRows(['Rice 1 bag Added'])
  await press('Undo')
  await expectRows(['Rice 2 cups Expires'])
  expect(await db.home.toArray()).toEqual(before)
})

test('what to use first is at the top of its section, and a row only moves once it is closed', async () => {
  const day = (days: number) => addDays(today, days)
  await db.ingredients.bulkPut(LIST.map((ingredient) => ({ ...ingredient, section: ingredient.id === 'milk' ? 'dairy' : 'produce' })))
  // Produce without a date counts as good for a week.
  await addHome({ ingredientId: 'rice' }, { expires: day(5) }, today)
  await addHome({ ingredientId: 'leeks' }, {}, day(-3))
  await addHome({ ingredientId: 'shallots' }, { expires: day(-2) }, today)
  await addHome({ ingredientId: 'zorb' }, {}, day(-2))
  await addHome({ ingredientId: 'milk' }, { expires: day(-9) }, today)
  const { press } = await open('/home')
  await expectRows(['Shallots Expired', 'Leeks Added', 'Rice Expires', 'Zorb Added', 'Milk Expired'])
  await press('Zorb')
  await field('Expires').setValue(day(-4))
  await expectRows(['Shallots Expired', 'Leeks Added', 'Rice Expires', 'Zorb Expired', 'Milk Expired'])
  await press('Zorb')
  await expectRows(['Zorb Expired', 'Shallots Expired', 'Leeks Added', 'Rice Expires', 'Milk Expired'])
})

test('an open row changes the amount, the dates and the section, and the trash can be undone', async () => {
  await addHome({ ingredientId: 'rice' }, { amount: { quantity: 2, unit: 'cup' } }, today)
  await addHome({ ingredientId: 'zorb' }, {}, today)
  const { page, press } = await open('/home')
  await expectRows(['Rice 2 cups Added', 'Zorb Added'])
  await press('Rice')
  await press('More Rice')
  await expectRows(['Rice 2¼ cups Added', 'Zorb Added'])
  await field('Expires').setValue(addDays(today, -1))
  await expectRows(['Rice 2¼ cups Expired', 'Zorb Added'])
  expect(page.find('.date.expired').exists()).toBe(true)
  await press('Clear the expiration date of Rice')
  await expectRows(['Rice 2¼ cups Added', 'Zorb Added'])

  // Neither a day to come nor an empty one can be when it was added.
  for (const wrong of [addDays(today, 1), '', '0202-01-01']) {
    await field('Added').setValue(wrong)
    await field('Added').trigger('blur')
    expect(field('Added').element.value).toBe(today)
  }
  await field('Added').setValue(addDays(today, -5))
  await vi.waitFor(async () => expect(await db.home.get('rice')).toEqual({ ingredientId: 'rice', amounts: [{ quantity: 2.25, unit: 'cup' }], added: addDays(today, -5) }))

  // An open row stays where it is until it closes.
  await field('Store section').setValue('deli')
  await vi.waitFor(async () => expect((await db.ingredients.get('rice'))!.section).toBe('deli'))
  await expectRows(['Rice 2¼ cups Added', 'Zorb Added'])
  await press('Rice')
  await expectRows(['Rice 2¼ cups Added', 'Zorb Added'])
  await press('Rice')
  await press('Remove Rice')
  await said('Removed Rice.')
  await expectRows(['Zorb Added'])
  await press('Undo')
  await vi.waitFor(() => expect(rows()).toHaveLength(2))
})

test('the home icon in the cart moves it home, the list shows what is there, and an undo takes it back', async () => {
  await addRecipe('Pilaf', ['2 cups rice', '2 leeks'])
  await putMeal({ date: today, slot: 'dinner' }, (await getRecipe('pilaf'))!)
  await setBought(weekStart(today), { kind: 'ingredient', id: 'rice' }, true)
  await addItem({ ingredientId: 'milk' }, { quantity: 1, unit: 'bottle' })
  await checkTyped((await db.typedItems.toArray())[0]!.id, true)
  await addItem({ ingredientId: 'rice' })
  const { page, press, expectList } = await open('/shopping')
  await expectList(['Leeks 2', 'Rice'])
  expect(page.find('.at-home').exists()).toBe(false)
  await press('In the cart')
  await press('Move everything in the cart to Home')
  await said('Moved 2 items to Home')
  await expectList(['Leeks 2', 'Rice'])
  // The one that was added by hand is still wanted. Its row has both icons.
  await vi.waitFor(() => expect(page.findAll('.item').map((row) => [row.find('.at-home').exists(), row.find('.by-hand').exists()])).toEqual([[false, false], [true, true]]))
  expect(page.get('.at-home').text()).toBe('You have this at home')

  await press('Undo')
  await press('In the cart')
  await expectList(['Leeks 2', 'Rice', 'Milk 1 bottle ✓', 'Rice 2 cups ✓'])
  expect(await db.home.count()).toBe(0)
  await press('Move everything in the cart to Home')
  await said('Moved 2 items to Home')
  await press('Home')
  await expectRows(['Rice 2 cups Added', 'Milk 1 bottle Added'])
})

const listed = (root: string) => screen.page.get(root).findAll('li .row').map((row) => row.text().replace(/\s+/g, ' '))
async function stock() {
  await addRecipe('Zorb stew', ['1 zorb', '2 cups rice', '1 teaspoon salt', '1 cup milk'], ['Beef'])
  await addRecipe('Leek pie', ['2 leeks|3 shallots', '1 teaspoon salt'], ['Beef'])
  await addRecipe('Rice bowl', ['1 cup rice'])
  await addRecipe('Toast', ['1 teaspoon salt'], ['Beef'])
  await addHome({ ingredientId: 'rice' }, {}, today)
  await addHome({ ingredientId: 'zorb' }, { expires: addDays(today, -1) }, today)
  await addHome({ ingredientId: 'shallots' }, {}, addDays(today, -4))
  await addHome({ ingredientId: 'salt' }, {}, today)
}

test('the home chip lists recipes that use what is there, the best ones first, and keeps that when going back', async () => {
  await stock()
  const { page, press } = await open('/recipes')
  await vi.waitFor(() => expect(listed('main')).toHaveLength(4))
  await press('Use what is at home')
  await vi.waitFor(() => expect(listed('main')).toEqual([
    expect.stringMatching(/^Zorb stew ?2 of 3.*Zorb \(expired\) ?, Rice$/),
    expect.stringMatching(/^Leek pie ?1 of 1.*Shallots instead of Leeks$/),
    expect.stringMatching(/^Rice bowl ?1 of 1.*Rice$/),
  ]))
  expect(page.get('.uses .error').text()).toContain('Zorb')
  await press('Beef')
  await vi.waitFor(() => expect(listed('main')).toHaveLength(2))
  // The address follows right after the list. No finger is that fast, but a test is.
  await flushPromises()
  await press('Leek pie')
  await vi.waitFor(() => expect(page.find('[aria-label="Back"]').exists()).toBe(true))
  await press('Back')
  await vi.waitFor(() => expect(listed('main')).toHaveLength(2))
  expect(page.get('[aria-label="Use what is at home"]').attributes('aria-pressed')).toBe('true')
  await db.home.clear()
  await vi.waitFor(() => expect(page.get('main').text()).toContain('No recipe here uses what you have at home.'))
})

test('the dice picks out of the recipes that use what is at home, and again after that', async () => {
  await stock()
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.99)
  const { page, press } = await open('/week')
  await press('Add lunch on Tuesday')
  await press('Use what is at home')
  await press('Beef')
  await vi.waitFor(() => expect(listed('dialog')).toHaveLength(2))
  await press('Pick a random recipe')
  // The last of the ranked list. By name alone, it would be Toast or Zorb stew.
  await said('Tuesday lunch: Leek pie')
  random.mockReturnValue(0.5)
  await page.get('[aria-label="Pick another recipe"]').trigger('click')
  await said('Tuesday lunch: Zorb stew')
})
