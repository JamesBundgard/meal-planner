// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { mount } from '@vue/test-utils'
import { beforeEach, expect, test, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { db } from '../../data/db'
import { putMeal } from '../../data/meals'
import { getRecipe, saveRecipe } from '../../data/recipes'
import { addTyped } from '../../data/shopping'
import { reset } from '../../data/testing'
import { toDay } from '../../domain/dates'
import { makeIngredient } from '../../domain/ingredient'
import { IngredientIndex, readEntries } from '../../domain/ingredientIndex'
import App from '../App.vue'
import { createAppRouter } from '../router'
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
  // The button only comes when the tick is stored.
  await vi.waitFor(() => expect(page.text()).toContain('Remove checked items'))
  await expectList(['Rice 2 cups ✓'])

  await press('Week')
  await press('Pilaf')
  await press('More servings')
  await vi.waitFor(() => expect(page.get('output').text()).toBe('5 servings'))
  await press('Close')
  await press('Shopping')
  await expectList(['Rice 2½ cups'])

  await press('Week')
  await press('Pilaf')
  await press('Fewer servings')
  await vi.waitFor(() => expect(page.get('output').text()).toBe('4 servings'))
  await press('Close')
  await press('Shopping')
  await expectList(['Rice 2 cups ✓'])
  page.unmount()
})
