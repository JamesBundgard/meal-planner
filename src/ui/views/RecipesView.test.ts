// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { db } from '../../data/db'
import { putMeal } from '../../data/meals'
import { getRecipe, saveRecipe } from '../../data/recipes'
import { dinner, reset } from '../../data/testing'
import { SAVED } from '../../domain/collection'
import { toDay } from '../../domain/dates'
import { makeIngredient } from '../../domain/ingredient'
import { IngredientIndex, readEntries } from '../../domain/ingredientIndex'
import { openApp, type Screen } from '../testing'

const rice = makeIngredient('Rice', new Set())
const recipe = (name: string, line: string) =>
  ({ name, collectionId: 'saved', servings: 4, ingredients: readEntries(line, new IngredientIndex([rice])), steps: [], link: '', notes: '', tags: [] })

/** Has another version of the recipe and the plan that are stored, and one new recipe. */
const FILE = JSON.stringify({
  format: 'meal-planner-library', version: 3, collections: [SAVED], ingredients: [rice], images: {},
  recipes: [{ ...recipe('Pilaf', '3 cups rice'), id: 'other-pilaf' }, { ...recipe('Toast', '1 slice bread'), id: 'toast' }],
  plans: [{ id: 'other-easy', collectionId: 'saved', name: 'Easy days', overview: '', meals: [{ kind: 'text', day: 0, slot: 'dinner', title: 'Soup' }] }],
})
let screen: Screen

async function chooseFile(text: string) {
  screen = await openApp('/recipes')
  const input = await vi.waitFor(() => screen.page.get<HTMLInputElement>('input[type=file]'))
  Object.defineProperty(input.element, 'files', { value: [new File([text], 'library.json')] })
  await input.trigger('change')
}
async function importFile() {
  await chooseFile(FILE)
  await vi.waitFor(() => expect(screen.page.get('dialog').text()).toMatch(/library\.json has different versions of these:.*Easy days.*Pilaf/s))
}
const expectOutcome = (text: string) => vi.waitFor(() => expect(screen.page.get('main [role=status]').text()).toContain(text))
const expectPage = (text: string) => vi.waitFor(() => expect(screen.page.get('main').text()).toContain(text))

beforeEach(async () => {
  await reset()
  await db.ingredients.put(rice)
  await saveRecipe(recipe('Pilaf', '2 cups rice'), 'pilaf')
  await db.plans.put({ id: 'easy', collectionId: 'saved', name: 'Easy days', overview: '', meals: [dinner(0, 'pilaf')] })
  await putMeal({ date: toDay(new Date()), slot: 'dinner' }, (await getRecipe('pilaf'))!)
})
afterEach(() => {
  vi.restoreAllMocks()
  screen.page.unmount()
})

test('an import with names that are taken replaces them after “Overwrite”', async () => {
  await importFile()
  await screen.press('Overwrite')
  await expectOutcome('Overwrote 1 plan: Easy days.')
  await screen.press('Toast')
  await expectPage('1 slice bread')
  // The meal of the week follows the new version.
  await screen.press('Shopping')
  await screen.expectList(['Rice 3 cups'])
  await screen.press('Recipes')
  await screen.press('More for recipes')
  await screen.press('Collections')
  await screen.press('Saved')
  await screen.press('Easy days')
  await expectPage('Soup')
})

test('an import with names that are taken only adds what is new after “Keep mine”', async () => {
  await importFile()
  await screen.press('Keep mine')
  await expectOutcome('Added 1 recipe.')
  await screen.press('Toast')
  await expectPage('1 slice bread')
  await screen.press('Shopping')
  await screen.expectList(['Rice 2 cups'])
  await screen.press('Recipes')
  await screen.press('More for recipes')
  await screen.press('Collections')
  await screen.press('Saved')
  await screen.press('Easy days')
  await expectPage('Pilaf')
  expect(screen.page.get('main').text()).not.toContain('Soup')
})

test('nutrition goes into an export and comes back, and stays the same for other servings', async () => {
  await saveRecipe({ ...recipe('Broth', '1 cup rice'), servings: 1, makes: 'Makes 1 pot', nutrition: { calories: 12, protein: 0 } }, 'broth')
  const saved: Blob[] = []
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => `blob:${saved.push(blob as Blob)}`)
  screen = await openApp('/recipes/broth')
  await screen.press('More for Broth')
  await screen.press('Export')
  await screen.press('Save file')
  await vi.waitFor(() => expect(saved).toHaveLength(1))
  screen.page.unmount()

  await reset()
  await chooseFile(await saved[0]!.text())
  await expectOutcome('Added 1 recipe.')
  await screen.press('Broth')
  await expectPage('Nutrition per serving')
  const values = () => screen.page.findAll('.nutrition dd').map((value) => value.text())
  expect(values()).toEqual(['12 kcal', '0 g'])
  await screen.press('More servings')
  await vi.waitFor(() => expect(screen.page.get('output').text()).toBe('2 batches'))
  expect(values()).toEqual(['12 kcal', '0 g'])
})

const rows = () => screen.page.findAll('main ul:not([aria-label]) .row > span:not(.thumb)').map((name) => name.element.firstChild?.textContent)
const search = () => screen.page.get<HTMLInputElement>('input[type=search]')

test('going back from a recipe keeps the search, the tags and the collection', async () => {
  await db.collections.put({ id: 'book', name: 'My Book' })
  await saveRecipe({ ...recipe('Bean soup', '1 cup rice'), collectionId: 'book', tags: ['Main', 'Quick'] }, 'bean')
  await saveRecipe({ ...recipe('Leek soup', '1 cup rice'), collectionId: 'book', tags: ['Main'] }, 'leek')
  await saveRecipe({ ...recipe('Pea soup', '1 cup rice'), tags: ['Main', 'Quick'] }, 'pea')
  screen = await openApp('/recipes')
  await vi.waitFor(() => expect(rows()).toHaveLength(4))
  await search().setValue('soup')
  await screen.press('Quick')
  await screen.page.get('main select').setValue('book')
  await vi.waitFor(() => expect(rows()).toEqual(['Bean soup']))
  // The address follows right after the list. No finger is that fast, but a test is.
  await flushPromises()
  await screen.press('Bean soup')
  await expectPage('Ingredients')
  await screen.press('Back')
  await vi.waitFor(() => expect(rows()).toEqual(['Bean soup']))
  expect(search().element.value).toBe('soup')
  expect(screen.page.get('[aria-pressed=true]').text()).toBe('Quick')
  expect(screen.page.get<HTMLSelectElement>('main select').element.value).toBe('book')

  // The tab opens the whole list again.
  await screen.press('Recipes')
  await vi.waitFor(() => expect(rows()).toHaveLength(4))
  expect(search().element.value).toBe('')

  // A search does not hide the recipes of a collection that is opened from its own page.
  await search().setValue('pea')
  await screen.press('More for recipes')
  await screen.press('Collections')
  await screen.press('My Book')
  await screen.press('Search these recipes')
  await vi.waitFor(() => expect(rows()).toEqual(['Bean soup', 'Leek soup']))
})

test('the rating note is with the notes of a recipe, also when it has no others', async () => {
  const draft = { collectionId: 'saved', servings: 4, ingredients: [], steps: [], link: '', tags: [], rating: 8 }
  await saveRecipe({ ...draft, name: 'Stew', notes: 'Serve with bread.', ratingNote: 'More pepper' }, 'stew')
  await saveRecipe({ ...draft, name: 'Slaw', notes: '', ratingNote: 'Less sugar' }, 'slaw')
  const notes = () => screen.page.findAll('main .notes').map((note) => note.text())
  screen = await openApp('/recipes/stew')
  await vi.waitFor(() => expect(notes()).toEqual(['More pepper', 'Serve with bread.']))
  expect(screen.page.get('.facts').text()).not.toContain('More pepper')
  screen.page.unmount()
  screen = await openApp('/recipes/slaw')
  await vi.waitFor(() => expect(notes()).toEqual(['Less sugar']))
  expect(screen.page.findAll('h2').map((title) => title.text())).toContain('Notes')
})

test('the list and the choice of a meal show the calories of the whole recipe, where they are known', async () => {
  const draft = { collectionId: 'saved', servings: 4, ingredients: [], steps: [], link: '', notes: '', tags: [], rating: 8 }
  await saveRecipe({ ...draft, name: 'Stew', nutrition: { calories: 750 } }, 'stew')
  await saveRecipe({ ...draft, name: 'Slaw' }, 'slaw')
  await saveRecipe({ ...draft, name: 'Jam', makes: 'Makes 1 jar', nutrition: { calories: 50 } }, 'jam')
  const total = `${(3000).toLocaleString()} cal in total for 4 servings`
  const facts = (name: string) => screen.page.findAll('li .row').find((row) => row.text().startsWith(name))!.get('.facts').text()
  screen = await openApp('/recipes')
  await vi.waitFor(() => expect(facts('Stew')).toContain(total))
  for (const name of ['Slaw', 'Jam']) expect(facts(name)).not.toContain('cal')
  await screen.press('Week')
  await screen.press('Add lunch on Monday')
  await vi.waitFor(() => expect(facts('Stew')).toContain(total))
})
