// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { mount } from '@vue/test-utils'
import { beforeEach, expect, test, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { db } from '../../data/db'
import { putMeal } from '../../data/meals'
import { getRecipe, saveRecipe } from '../../data/recipes'
import { addTyped, checkTyped, listWeeks, setBought } from '../../data/shopping'
import { reset } from '../../data/testing'
import { addDays, toDay } from '../../domain/dates'
import { makeIngredient } from '../../domain/ingredient'
import { IngredientIndex, readEntries } from '../../domain/ingredientIndex'
import App from '../App.vue'
import { createAppRouter } from '../router'
import { PAUSE } from '../cart'
import { openApp } from '../testing'

beforeEach(reset)

test('a tick that could not be stored goes back, with a message until people go to another page', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await addTyped('Milk')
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
  for (const text of ['Milk', 'Eggs', 'Soap']) await addTyped(text)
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

  await press('Take everything in the cart off')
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
  await addTyped('Soap')
  const [first, second] = (await listWeeks()).map(({ week }) => week)
  for (const week of [first!, second!]) await setBought(week, { kind: 'ingredient', id: 'salt' }, true)
  await checkTyped((await db.typedItems.toArray())[0]!.id, true)
  const { page, press, expectList } = await openApp('/shopping')
  await expectList(['Rice 2 cups', 'Rice 2 cups'])
  const progress = () => page.findAll('main header small').map((text) => text.text())
  expect(progress()).toEqual(['In the cart: 2 / 3', 'In the cart: 1 / 2'])

  // Each week has its own cart. This opens and clears that of the second one.
  await press('In the cart')
  await press('Take everything in the cart off')
  await vi.waitFor(() => expect(progress()).toEqual(['In the cart: 2 / 3', 'In the cart: 0 / 1']))
  expect(await db.typedItems.count()).toBe(1)
  await press('Show 1 removed item')
  await vi.waitFor(() => expect(progress()).toEqual(['In the cart: 2 / 3', 'In the cart: 1 / 2']))
  page.unmount()
})
