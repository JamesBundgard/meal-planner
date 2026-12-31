// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { db } from '../../data/db'
import { getRecipe, listRecipes, saveRecipe } from '../../data/recipes'
import { reset } from '../../data/testing'
import { makeIngredient } from '../../domain/ingredient'
import App from '../App.vue'
import { createAppRouter } from '../router'

let page: VueWrapper

async function open(path: string) {
  const router = createAppRouter(createMemoryHistory())
  await router.push(path)
  page = mount(App, { global: { plugins: [router] }, attachTo: document.body })
  await vi.waitFor(() => expect(page.find('form').exists()).toBe(true))
  return router
}
/** The field whose label starts with a text. */
const field = (label: string) => page.findAll('label').find((found) => found.text().startsWith(label))!.find('input, textarea')
const submit = async () => {
  await page.find('form').trigger('submit')
  await flushPromises()
}

beforeEach(async () => {
  await reset()
  await db.ingredients.put(makeIngredient('Rice', new Set()))
})
afterEach(() => {
  vi.restoreAllMocks()
  page.unmount()
})

test('saves a new recipe, with text that was still being typed, and opens it', async () => {
  const router = await open('/recipes/new')
  await field('Name').setValue(' Fried rice ')
  await page.find('input.text').setValue('2 cups rice')
  await field('Instructions').setValue('1. Cook.\n\n2. Eat.')
  await submit()
  const [recipe] = await vi.waitFor(async () => {
    const recipes = await listRecipes()
    expect(recipes).toHaveLength(1)
    return recipes
  })
  expect(await getRecipe(recipe!.id)).toMatchObject({
    name: 'Fried rice', collectionId: 'saved', servings: 4, steps: ['Cook.', 'Eat.'], ingredients: [{ ingredientId: 'rice', amount: { quantity: 2, unit: 'cup' } }],
  })
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe(`/recipes/${recipe!.id}`))
})

test('an edit keeps what the form does not show', async () => {
  await saveRecipe({ name: 'Rice', collectionId: 'saved', servings: 4, ingredients: [], steps: ['Cook.'], link: '', notes: '', tags: ['Main'], ratingNote: 'Good', description: 'Plain.' }, 'rice')
  await open('/recipes/rice/edit')
  await field('Servings').setValue(6)
  await submit()
  await vi.waitFor(async () => expect((await getRecipe('rice'))!.servings).toBe(6))
  expect(await getRecipe('rice')).toMatchObject({ name: 'Rice', steps: ['Cook.'], tags: ['Main'], ratingNote: 'Good', description: 'Plain.' })
})

test('a failed save says so and keeps the text', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await open('/recipes/new')
  await field('Name').setValue('Soup')
  vi.spyOn(db.recipes, 'put').mockRejectedValue(new Error('Full'))
  await submit()
  await vi.waitFor(() => expect(page.find('form [role=alert]').text()).toContain('could not be saved'))
  expect((field('Name').element as HTMLInputElement).value).toBe('Soup')
})

test('refuses a link that is not a web address', async () => {
  await open('/recipes/new')
  await field('Name').setValue('Soup')
  await field('Link').setValue('javascript:alert(1)')
  await submit()
  expect(page.find('form [role=alert]').text()).toContain('Enter a web address')
  expect(await listRecipes()).toEqual([])
})

/** The values on the recipe page. */
const nutrition = () => page.findAll('.nutrition div').map((row) => `${row.get('dt').text()} ${row.get('dd').text()}`)

test('nutrition is optional, and is typed, changed and cleared in the form', async () => {
  await open('/recipes/new')
  expect((page.get('details').element as HTMLDetailsElement).open).toBe(false)
  await field('Name').setValue('Toast')
  await submit()
  await vi.waitFor(() => expect(page.get('h1').text()).toBe('Toast'))
  expect(page.text()).not.toContain('Nutrition')
  const { id } = (await listRecipes())[0]!
  expect((await getRecipe(id))!.nutrition).toBeUndefined()
  page.unmount()

  await open(`/recipes/${id}/edit`)
  await field('Calories').setValue('1234')
  await field('Total fat').setValue('1.5')
  await field('Sodium').setValue('0')
  await submit()
  await vi.waitFor(() => expect(nutrition()).toEqual([`Calories ${(1234).toLocaleString()} kcal`, `Total fat ${(1.5).toLocaleString()} g`, 'Sodium 0 mg']))
  page.unmount()

  await open(`/recipes/${id}/edit`)
  expect((page.get('details').element as HTMLDetailsElement).open).toBe(true)
  await field('Calories').setValue('')
  await field('Servings').setValue(2)
  await submit()
  await vi.waitFor(() => expect(nutrition()).toEqual([`Total fat ${(1.5).toLocaleString()} g`, 'Sodium 0 mg']))
  page.unmount()

  await open(`/recipes/${id}/edit`)
  await field('Total fat').setValue('')
  await field('Sodium').setValue('')
  await submit()
  await vi.waitFor(() => expect(page.get('h1').text()).toBe('Toast'))
  expect(page.text()).not.toContain('Nutrition')
  expect((await getRecipe(id))!.nutrition).toBeUndefined()
})

test('a rating note is added, changed and removed in the form, also without a rating', async () => {
  const router = await open('/recipes/new')
  await field('Name').setValue('Toast')
  await field('Rating note').setValue(' Less butter ')
  await submit()
  await vi.waitFor(() => expect(page.find('.notes').exists() && page.get('.notes').text()).toBe('Less butter'))
  const { id } = (await listRecipes())[0]!
  expect((await getRecipe(id))!.rating).toBeUndefined()

  await router.push(`/recipes/${id}/edit`)
  await vi.waitFor(() => expect((field('Rating note').element as HTMLTextAreaElement).value).toBe('Less butter'))
  await field('Rating note').setValue('More jam')
  // It counts as a change that would be lost.
  const confirm = vi.fn(() => false)
  vi.stubGlobal('confirm', confirm)
  await router.push('/week')
  expect(confirm).toHaveBeenCalledOnce()
  vi.unstubAllGlobals()
  await submit()
  await vi.waitFor(() => expect(page.find('.notes').exists() && page.get('.notes').text()).toBe('More jam'))

  await router.push(`/recipes/${id}/edit`)
  await vi.waitFor(() => expect(page.find('form').exists()).toBe(true))
  await field('Rating note').setValue(' ')
  await submit()
  await vi.waitFor(() => expect(page.find('h1').text()).toBe('Toast'))
  expect(page.find('.notes').exists()).toBe(false)
  expect((await getRecipe(id))!.ratingNote).toBeUndefined()
})
