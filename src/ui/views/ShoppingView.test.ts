// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { mount, type VueWrapper } from '@vue/test-utils'
import { beforeEach, expect, test, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { db } from '../../data/db'
import { putMeal } from '../../data/meals'
import { getRecipe, saveRecipe } from '../../data/recipes'
import { addItem, checkTyped, listWeeks, setBought } from '../../data/shopping'
import { addText, reset } from '../../data/testing'
import { addDays, toDay } from '../../domain/dates'
import { makeIngredient } from '../../domain/ingredient'
import { IngredientIndex, readEntries } from '../../domain/ingredientIndex'
import App from '../App.vue'
import { createAppRouter } from '../router'
import { PAUSE } from '../cart'
import { openApp } from '../testing'

beforeEach(reset)

/** Rice and salt, a recipe of 2 cups of rice for four, and that recipe today. */
async function planPilaf(lines = ['2 cups rice', '1 teaspoon salt']) {
  const list = ['Rice', 'Salt', 'Brown rice'].map((name) => makeIngredient(name, new Set()))
  await db.ingredients.bulkPut(list)
  await saveRecipe({ name: 'Pilaf', collectionId: 'saved', servings: 4, ingredients: lines.flatMap((line) => readEntries(line, new IngredientIndex(list))), steps: [], link: '', notes: '', tags: [] }, 'pilaf')
  await putMeal({ date: toDay(new Date()), slot: 'dinner' }, (await getRecipe('pilaf'))!)
}

test('a tick that could not be stored goes back, with a message until people go to another page', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await addText('Milk')
  const router = createAppRouter(createMemoryHistory())
  await router.push('/shopping')
  const page = mount(App, { global: { plugins: [router] }, attachTo: document.body })
  const box = await vi.waitFor(() => page.get<HTMLInputElement>('input[type=checkbox]'))

  const failing = vi.spyOn(db.typedItems, 'update').mockRejectedValue(new Error('Full'))
  await box.setValue(true)
  await vi.waitFor(() => expect(page.find('.toast').text()).toContain('could not be saved'))
  expect(box.element.checked).toBe(false)
  await router.push('/recipes')
  expect(page.find('.toast').exists()).toBe(false)

  failing.mockRestore()
  await router.push('/shopping')
  await (await vi.waitFor(() => page.get('input[type=checkbox]'))).setValue(true)
  await vi.waitFor(async () => expect((await db.typedItems.toArray())[0]!.checked).toBe(true))
  await vi.waitFor(() => expect(page.get<HTMLInputElement>('input[type=checkbox]').element.checked).toBe(true))
})

test('pressing an item opens and closes its details, and only the checkbox ticks it', async () => {
  for (const text of ['Milk', 'Eggs']) await addText(text)
  const { page, press, expectList } = await openApp('/shopping')
  await expectList(['Eggs', 'Milk'])
  const row = () => page.findAll('main .item').find((found) => found.text().includes('Milk'))!
  const isOpen = () => row().get('button').attributes('aria-expanded')
  await row().get('.name').trigger('click')
  expect(isOpen()).toBe('true')
  await expectList(['Eggs', 'Milk'])
  await row().get('.name').trigger('click')
  expect(isOpen()).toBe('false')

  const box = row().get('input')
  expect(box.attributes('aria-label')).toBe('Milk')
  await box.trigger('click')
  await expectList(['Eggs', 'Milk ✓'])
  expect(isOpen()).toBe('false')
  // The same goes for the cart.
  await vi.waitFor(() => expect(page.find('.cart').exists()).toBe(true), 3000)
  await press('In the cart')
  await row().get('.name').trigger('click')
  expect(isOpen()).toBe('true')
  await expectList(['Eggs', 'Milk ✓'])
  page.unmount()
})

test('a ticked item opens again when more servings need more of it, and the tick returns when that is undone', async () => {
  const rice = makeIngredient('Rice', new Set())
  await db.ingredients.put(rice)
  await saveRecipe({ name: 'Pilaf', collectionId: 'saved', servings: 4, ingredients: readEntries('2 cups rice', new IngredientIndex([rice])), steps: [], link: '', notes: '', tags: [] }, 'pilaf')
  await putMeal({ date: toDay(new Date()), slot: 'dinner' }, (await getRecipe('pilaf'))!)
  const { page, press, expectList } = await openApp('/shopping')
  await expectList(['Rice 2 cups'])
  await page.get('main .item input').setValue(true)
  await expectList(['Rice 2 cups ✓'])
  await vi.waitFor(() => expect(page.text()).toContain('1 / 1'))

  await press('Week')
  await press('Change Pilaf')
  await press('More servings')
  await vi.waitFor(() => expect(page.get('output').text()).toBe('5 servings'))
  await press('Close')
  await press('Shopping')
  await expectList(['Rice 2½ cups'])

  await press('Week')
  await press('Change Pilaf')
  await press('Fewer servings')
  await vi.waitFor(() => expect(page.get('output').text()).toBe('4 servings'))
  await press('Close')
  await press('Shopping')
  await press('In the cart')
  await expectList(['Rice 2 cups ✓'])
  page.unmount()
})

test('ticked items go to the cart together after a pause, and come back from there', async () => {
  for (const text of ['Milk', 'Eggs', 'Soap']) await addText(text)
  const { page, press, expectList } = await openApp('/shopping')
  await expectList(['Eggs', 'Milk', 'Soap'].sort())
  const tick = (name: string, on: boolean) => page.findAll('main .item').find((row) => row.text().includes(name))!.get('input').setValue(on)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    const wait = (time: number) => vi.advanceTimersByTimeAsync(time)
    await tick('Eggs', true)
    await wait(PAUSE - 100)
    await tick('Milk', true)
    await tick('Soap', true)
    // The last tick starts the pause again, so nothing has moved yet.
    await wait(PAUSE - 100)
    expect(page.findAll('main .item')).toHaveLength(3)
    // A change of mind in time.
    await tick('Soap', false)
    await wait(PAUSE + 100)
  } finally {
    vi.useRealTimers()
  }
  await expectList(['Soap'])
  expect(page.get('main').text()).toContain('2 / 3')

  await press('In the cart')
  await expectList(['Soap', 'Eggs ✓', 'Milk ✓'])
  await tick('Eggs', false)
  await vi.waitFor(() => expect(page.get('.cart').text()).toBe('In the cart 1'), 3000)
  await expectList(['Eggs', 'Soap', 'Milk ✓'].sort((a, b) => Number(a.includes('✓')) - Number(b.includes('✓'))))

  await press('Move everything in the cart')
  await expectList(['Eggs', 'Soap'])
  expect(page.find('.cart').exists()).toBe(false)
  expect((await db.typedItems.toArray()).map(({ text }) => text).sort()).toEqual(['Eggs', 'Soap'])
  page.unmount()
})

test('staples and typed items count like the others, and a cleared cart can be shown again', async () => {
  const [rice, salt] = [makeIngredient('Rice', new Set()), makeIngredient('Salt', new Set())]
  await db.ingredients.bulkPut([rice, salt])
  const ingredients = ['2 cups rice', '1 teaspoon salt'].flatMap((line) => readEntries(line, new IngredientIndex([rice, salt])))
  await saveRecipe({ name: 'Pilaf', collectionId: 'saved', servings: 4, ingredients, steps: [], link: '', notes: '', tags: [] }, 'pilaf')
  for (const days of [0, 7]) await putMeal({ date: addDays(toDay(new Date()), days), slot: 'dinner' }, (await getRecipe('pilaf'))!)
  await addText('Soap')
  const [first, second] = (await listWeeks()).map(({ week }) => week)
  for (const week of [first!, second!]) await setBought(week, { kind: 'ingredient', id: 'salt' }, true)
  await checkTyped((await db.typedItems.toArray())[0]!.id, true)
  const { page, press, expectList } = await openApp('/shopping')
  await expectList(['Rice 2 cups', 'Rice 2 cups'])
  const progress = () => page.findAll('main .progress small').map((text) => text.text())
  expect(progress()).toEqual(['In the cart: 2 / 3', 'In the cart: 1 / 2'])

  // Each week has its own cart. This opens and clears that of the second one.
  await press('In the cart')
  await press('Move everything in the cart')
  await vi.waitFor(() => expect(progress()).toEqual(['In the cart: 2 / 3', 'In the cart: 0 / 1']))
  expect(await db.typedItems.count()).toBe(1)
  await press('Show 1 removed item')
  await vi.waitFor(() => expect(progress()).toEqual(['In the cart: 2 / 3', 'In the cart: 1 / 2']))
  page.unmount()
})

type Page = Awaited<ReturnType<typeof openApp>>['page']
const find = (page: Page, label: string) => page.findAll('input, select, button').filter((element) => element.attributes('aria-label') === label).at(-1)!
const field = (page: Page, label: string) => vi.waitFor(() => {
  const found = find(page, label)
  if (!found) throw new Error(`There is no “${label}”`)
  return found
})
const valueOf = (page: Page, label: string) => (find(page, label).element as HTMLInputElement).value
const rowsIn = (page: Page) => page.findAll('dialog li').map((row) => row.text())

/** Presses the row of an item. What is open in it has buttons that start with the same name. */
const pressRow = (page: VueWrapper, name: string) =>
  vi.waitFor(() => page.findAll('main .opener').find((row) => row.get('.name').text() === name)!.trigger('click'))

test('the plus finds an ingredient, with the unit that recipes use, and adds it next to the planned one', async () => {
  await planPilaf()
  const { page, press, expectList } = await openApp('/shopping')
  await expectList(['Rice 2 cups', 'Salt'])
  await press('Add an item')
  const search = await field(page, 'Search ingredients')
  expect(document.activeElement).toBe(search.element)
  await search.setValue('ric')
  await vi.waitFor(() => expect(rowsIn(page)).toEqual(['Rice', 'Brown rice', 'Create “ric”']))
  await search.setValue('RICE')
  await vi.waitFor(() => expect(rowsIn(page)).toEqual(['Rice', 'Brown rice']))
  await press('Rice')
  await field(page, 'Unit of Rice')
  expect(valueOf(page, 'Unit of Rice')).toBe('cup')
  await press('More Rice')
  await press('More Rice')
  await vi.waitFor(() => expect(valueOf(page, 'Amount of Rice')).toBe('½'))
  await press('Add')
  await expectList(['Rice ½ cup', 'Rice 2 cups', 'Salt'])
  expect(page.find('dialog').exists()).toBe(false)
  expect(page.get('.toast').text()).toContain('Added Rice.')
  expect(page.findAll('main .item').map((row) => row.text().includes('added by hand'))).toEqual([true, false, false])
  page.unmount()
})

test('an ingredient that is not there can be created, and is there the next time', async () => {
  const { page, press, expectList } = await openApp('/shopping')
  await vi.waitFor(() => expect(page.text()).toContain('Nothing on the list yet'))
  await press('Add an item')
  await (await field(page, 'Search ingredients')).setValue('2 bags dish soap')
  await press('Create “dish soap”')
  await vi.waitFor(() => expect(page.get('dialog').text()).toContain('New ingredient'))
  expect([valueOf(page, 'Amount of Dish soap'), valueOf(page, 'Unit of Dish soap')]).toEqual(['2', 'bag'])
  await page.get('dialog .section select').setValue('dry')
  await press('Add')
  await expectList(['Dish soap 2 bags'])
  expect(page.get('main .group').text()).toBe('Dry goods')

  await press('Add an item')
  await (await field(page, 'Search ingredients')).setValue(' dish  SOAPS')
  await vi.waitFor(() => expect(rowsIn(page)).toEqual(['Dish soap']))
  await page.get('dialog form').trigger('submit')
  await field(page, 'Unit of Dish soap')
  await press('Add')
  await expectList(['Dish soap 2 bags', 'Dish soap'])
  expect(await db.ingredients.count()).toBe(1)
  page.unmount()
})

test('amount and unit change in the open row until the plan changes, and items added by hand stay', async () => {
  await planPilaf()
  await addItem({ ingredientId: 'brown-rice' }, { quantity: 1, unit: 'bag' })
  const { page, press, expectList } = await openApp('/shopping')
  await pressRow(page, 'Rice')
  await press('More Rice')
  await press('More Rice')
  await expectList(['Brown rice 1 bag', 'Rice 2½ cups', 'Salt'])
  await vi.waitFor(() => expect(page.get('.details').text()).toContain('Planned2 cups'))
  await vi.waitFor(() => expect(page.get('.details').element.lastElementChild!.textContent).toContain('Store section'))
  await (await field(page, 'Amount of Rice')).setValue('1/4')
  await expectList(['Brown rice 1 bag', 'Rice ¼ cup', 'Salt'])
  expect(find(page, 'Less Rice').attributes('disabled')).toBeDefined()
  await find(page, 'Unit of Rice').setValue('tablespoon')
  await expectList(['Brown rice 1 bag', 'Rice 4 tbsp', 'Salt'])
  // What is no amount changes nothing.
  await find(page, 'Amount of Rice').setValue('some')
  expect(valueOf(page, 'Amount of Rice')).toBe('4')
  await pressRow(page, 'Rice')
  await pressRow(page, 'Brown rice')
  await press('More Brown rice')
  await expectList(['Brown rice 2 bags', 'Rice 4 tbsp', 'Salt'])

  await press('Week')
  await press('Change Pilaf')
  await press('More servings')
  await vi.waitFor(() => expect(page.get('output').text()).toBe('5 servings'))
  await press('Close')
  await press('Shopping')
  await expectList(['Brown rice 2 bags', 'Rice 2½ cups', 'Salt'])
  page.unmount()
})

test('an empty amount brings back the planned one', async () => {
  await planPilaf()
  const { page, press, expectList } = await openApp('/shopping')
  await pressRow(page, 'Rice')
  await (await field(page, 'Amount of Rice')).setValue('')
  await vi.waitFor(() => expect(valueOf(page, 'Amount of Rice')).toBe('2'))
  await press('More Rice')
  await expectList(['Rice 2¼ cups', 'Salt'])
  await find(page, 'Amount of Rice').setValue('')
  await expectList(['Rice 2 cups', 'Salt'])
  page.unmount()
})

test('the staple icon shows its state, and the item moves once its row closes', async () => {
  await planPilaf()
  const { page, press, expectList } = await openApp('/shopping')
  const groups = () => page.findAll('main .group').map((group) => group.text())
  await expectList(['Rice 2 cups', 'Salt'])
  await pressRow(page, 'Rice')
  const pressed = () => page.get('.details [aria-pressed]').attributes()
  await vi.waitFor(() => expect(pressed()).toMatchObject({ 'aria-pressed': 'false', 'aria-label': 'Rice: not a staple' }))
  await press('Rice: not a staple')
  await vi.waitFor(() => expect(pressed()).toMatchObject({ 'aria-pressed': 'true', 'aria-label': 'Rice: a staple' }))
  expect(groups()).toEqual(['Dry goods', 'Staples to check at home'])
  await pressRow(page, 'Rice')
  await vi.waitFor(() => expect(groups()).toEqual(['Staples to check at home']))
  await expectList(['Rice', 'Salt'])
  page.unmount()
})

test('amounts that don’t add up each have a line, and the trash takes an item off', async () => {
  await planPilaf(['2 cups rice', '1 pound rice'])
  await addItem({ ingredientId: 'salt' })
  const { page, press, expectList } = await openApp('/shopping')
  await expectList(['Rice 2 cups + 1 lb', 'Salt'])
  await pressRow(page, 'Rice')
  await vi.waitFor(() => expect(page.findAll('.amount-control')).toHaveLength(2))
  await press('More Rice')
  await expectList(['Rice 2 cups + 1¼ lb', 'Salt'])
  await page.get('.amount-control input').setValue('')
  await expectList(['Rice 1¼ lb', 'Salt'])
  await press('Remove Rice')
  await expectList(['Salt'])
  await pressRow(page, 'Salt')
  await press('Remove Salt')
  await expectList([])
  await press('Show 1 removed item')
  await press('In the cart')
  await expectList(['Rice 1¼ lb ✓'])
  page.unmount()
})
