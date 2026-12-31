import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import type { Collection } from '../domain/collection'
import { parseLibrary, type Library } from '../domain/libraryFile'
import type { Plan } from '../domain/plan'
import type { ImportResult } from '../domain/planImport'
import type { Recipe } from '../domain/recipe'
import type { Conflicts, Decision } from '../domain/recipeImport'
import { UserError } from '../domain/userError'
import { listContents, saveCollection } from './collections'
import { db } from './db'
import { importLibrary as importWith } from './importLibrary'
import { putMeal } from './meals'
import { changePlan } from './plans'
import { saveRecipe } from './recipes'
import { dinner, reset } from './testing'

const importLibrary = (file: Library, decision?: Decision) => importWith(file, { decision })

const recipe = { id: 'chili', collectionId: 'saved', name: 'Chili', servings: 4, ingredients: [{ text: 'salt', substitutions: [] }], steps: [], link: '', notes: '', tags: [] as string[] }
const library = {
  format: 'meal-planner-library',
  version: 3,
  collections: [{ id: 'saved', name: 'Saved' }],
  ingredients: [],
  recipes: [recipe],
  images: { chili: 'data:image/webp;base64,AA==' },
  plans: [{ id: 'p1', collectionId: 'saved', name: 'Plan 1', overview: 'Easy.', meals: [dinner(0, 'chili')] }],
}

beforeEach(reset)

const EMPTY: ImportResult = { added: [], overwritten: [], collectionsAdded: [], recipesAdded: 0, recipesUpdated: 0, kept: [], renamed: [], unchanged: 0, weeksAdded: [], weeksReplaced: [], weeksKept: [], itemsAdded: 0, homeAdded: 0, homeReplaced: [], homeKept: [] }

const make = (id: string, name: string, ingredients: string[] = ['salt']): Recipe => ({
  ...recipe, id, name, ingredients: ingredients.map((text) => ({ text, substitutions: [] })),
})

/** A file with one plan, whose recipes are planned for dinner from Monday on. */
function file(name: string, recipes: Recipe[], extra: Partial<Library> = {}): Library {
  const meals = recipes.map(({ id }, day) => dinner(day, id))
  const plan = { id: `id of ${name}`, collectionId: 'saved', name, overview: '', meals }
  return parseLibrary(JSON.stringify({ ...library, images: {}, recipes, plans: [plan], ...extra }))
}

/** How a conflict names a plan that `file` made. */
const ref = (name: string) => ({ id: `id of ${name}`, name })

async function stored() {
  const recipes = await db.recipes.toArray()
  return Object.fromEntries(recipes.map(({ name, ingredients }) => [name, ingredients.map(({ text }) => text).join('; ')]))
}

async function recipesIn(name: string) {
  const plan = (await db.plans.toArray()).find((other) => other.name === name)!
  return (await db.recipes.bulkGet(plan.meals.flatMap((meal) => (meal.kind === 'recipe' ? meal.recipeId : [])))).map((found) => found?.name)
}

const everything = () => Promise.all(db.tables.map((table) => table.toArray()))

test('adds a file, and changes nothing when it is imported again', async () => {
  const parsed = parseLibrary(JSON.stringify(library))
  expect(await importLibrary(parsed)).toEqual({ ...EMPTY, added: ['Plan 1'], recipesAdded: 1 })
  expect(await db.recipeImages.count()).toBe(1)
  expect(await importLibrary(parsed)).toEqual({ ...EMPTY, unchanged: 1 })
})

test('asks before it overwrites, and writes nothing until then', async () => {
  await importLibrary(file('Plan 1', [make('a', 'Chili')]))
  await db.recipes.update('a', { rating: 9 })
  const before = await everything()
  expect(await importLibrary(file('plan  1 ', [make('a', 'Chili')]))).toEqual({ conflicts: { plans: [ref('Plan 1')], recipes: [], canKeep: false } })
  expect(await importLibrary(file('Plan 1', [make('a', 'Chili')]), { plans: [ref('Plan 2')], recipes: [] })).toEqual({ conflicts: { plans: [ref('Plan 1')], recipes: [], canKeep: false } })
  expect(await everything()).toEqual(before)
})

test('overwriting keeps ids, so planned weeks follow, and keeps recipes that are no longer used', async () => {
  await importLibrary(file('Plan 1', [make('a', 'Chili'), make('b', 'Soup')]))
  await putMeal({ date: '2026-12-28', slot: 'dinner' }, (await db.recipes.get('a'))!)
  const next = file('PLAN 1', [make('x', 'Chili', ['2 onions']), make('b', 'Tacos', ['tortillas'])])
  next.plans[0]!.id = 'another id'
  expect(await importLibrary(next, { plans: [ref('Plan 1')], recipes: [] })).toEqual({ ...EMPTY, overwritten: ['Plan 1'], recipesAdded: 1, recipesUpdated: 1 })
  expect((await db.plans.toArray()).map(({ id, name }) => [id, name])).toEqual([['id of Plan 1', 'Plan 1']])
  expect(await db.recipes.get('a')).toMatchObject({ name: 'Chili', ingredients: [{ text: '2 onions' }] })
  expect((await db.meals.toArray())[0]).toMatchObject({ recipeId: 'a' })
  // "Tacos" came with the id of "Soup", which must not turn into it.
  expect(await db.recipes.get('b')).toMatchObject({ name: 'Soup' })
  expect(await recipesIn('Plan 1')).toEqual(['Chili', 'Tacos'])
})

test('overwriting finds a recipe that was renamed in the app', async () => {
  await importLibrary(file('Plan 1', [make('a', 'Chili')]))
  await db.recipes.update('a', { name: 'My chili' })
  await importLibrary(file('Plan 1', [make('a', 'Chili')]), { plans: [ref('Plan 1')], recipes: [] })
  expect(await stored()).toEqual({ Chili: 'salt' })
})

test('shares an identical recipe between plans', async () => {
  await importLibrary(file('Plan 1', [make('a', 'Chili')]))
  expect(await importLibrary(file('Plan 2', [make('b', 'chili')]))).toEqual({ ...EMPTY, added: ['Plan 2'] })
  expect(await stored()).toEqual({ Chili: 'salt' })
  expect(await recipesIn('Plan 2')).toEqual(['Chili'])
})

test('adds the plan name to a different recipe with the same name, once', async () => {
  await importLibrary(file('Plan 1', [make('a', 'Chili')]))
  await saveRecipe(make('', 'Soup'), 'mine')
  const second = file('Plan 2', [make('a', 'Chili', ['beans']), make('s', 'Soup', ['peas'])])
  const names = ['Chili (Plan 2)', 'Soup (Plan 2)']
  expect(await importLibrary(second)).toEqual({ ...EMPTY, added: ['Plan 2'], recipesAdded: 2, renamed: names })
  expect(await stored()).toEqual({ Chili: 'salt', Soup: 'salt', 'Chili (Plan 2)': 'beans', 'Soup (Plan 2)': 'peas' })
  expect(await recipesIn('Plan 1')).toEqual(['Chili'])
  expect(await recipesIn('Plan 2')).toEqual(names)
  expect(await importLibrary(second)).toEqual({ ...EMPTY, unchanged: 1 })
  // A new version updates the renamed recipe.
  const newer = file('Plan 2', [make('a', 'Chili', ['lentils'])])
  expect(await importLibrary(newer, { plans: [ref('Plan 2')], recipes: [] })).toMatchObject({ recipesAdded: 0, recipesUpdated: 1, renamed: [] })
  expect(await stored()).toMatchObject({ Chili: 'salt', 'Chili (Plan 2)': 'lentils' })
})

test('an overwrite leaves another recipe alone that another plan uses too, and changes the same one for both', async () => {
  await importLibrary(file('Plan 1', [make('a', 'Chili')]))
  await importLibrary(file('Plan 2', [make('a', 'Chili')]))
  await importLibrary(file('Plan 1', [make('b', 'Chili', ['beans'])]), { plans: [ref('Plan 1')], recipes: [] })
  expect(await stored()).toEqual({ Chili: 'salt', 'Chili (Plan 1)': 'beans' })
  expect(await recipesIn('Plan 2')).toEqual(['Chili'])
  await importLibrary(file('Plan 2', [make('a', 'Chili', ['peas'])]), { plans: [ref('Plan 2')], recipes: [] })
  expect(await stored()).toEqual({ Chili: 'peas', 'Chili (Plan 1)': 'beans' })
})

test('one file can update a recipe that its plans share', async () => {
  const shared = (ingredient: string) => {
    const one = file('Plan 1', [make('a', 'Chili', [ingredient])])
    return { ...one, plans: [one.plans[0]!, { ...one.plans[0]!, id: 'p2', name: 'Plan 2' }] }
  }
  await importLibrary(shared('salt'))
  expect(await importLibrary(shared('beans'))).toEqual({ conflicts: { plans: [ref('Plan 1'), { id: 'p2', name: 'Plan 2' }], recipes: [], canKeep: false } })
  await importLibrary(shared('beans'), { plans: [ref('Plan 1'), { id: 'p2', name: 'Plan 2' }], recipes: [] })
  expect(await stored()).toEqual({ Chili: 'beans' })
})

test('applies the same rule to two plans in one file', async () => {
  const recipes = [make('a', 'Chili'), make('b', 'Chili', ['beans'])]
  const plans: Plan[] = ['a', 'b'].map((id) => ({
    id: `p${id}`, collectionId: 'saved', name: `Plan ${id}`, overview: '', meals: [dinner(0, id)],
  }))
  await importLibrary(file('', [], { recipes, plans }))
  expect(await stored()).toEqual({ Chili: 'salt', 'Chili (Plan b)': 'beans' })
  expect(await recipesIn('Plan b')).toEqual(['Chili (Plan b)'])
})

test('a separate recipe that differs waits for a decision', async () => {
  await saveRecipe(make('', 'Pesto', ['basil']), 'mine')
  const loose = file('', [], { recipes: [make('p', 'pesto', ['parsley']), make('s', 'Stock')], plans: [] })
  const before = await everything()
  const conflicts = { plans: [], recipes: [{ id: 'mine', name: 'Pesto' }], canKeep: true }
  expect(await importLibrary(loose)).toEqual({ conflicts })
  expect(await everything()).toEqual(before)
  expect(await importLibrary(loose, 'keep')).toEqual({ ...EMPTY, recipesAdded: 1, kept: ['Pesto'] })
  expect(await stored()).toEqual({ Pesto: 'basil', Stock: 'salt' })
  // Overwriting keeps the stored id.
  expect(await importLibrary(loose, conflicts)).toEqual({ ...EMPTY, recipesUpdated: 1, unchanged: 1 })
  expect(await db.recipes.get('mine')).toMatchObject({ name: 'pesto', ingredients: [{ text: 'parsley' }] })
  expect(await importLibrary(loose)).toEqual({ ...EMPTY, unchanged: 2 })
})

test('a separate recipe is matched by id before name', async () => {
  await saveRecipe(make('', 'My pesto', ['basil']), 'a')
  await saveRecipe(make('', 'Pesto', ['kale']), 'b')
  const loose = file('', [], { recipes: [make('a', 'Pesto', ['basil'])], plans: [] })
  expect(await importLibrary(loose)).toMatchObject({ conflicts: { recipes: [{ id: 'a', name: 'My pesto', newName: 'Pesto' }] } })
})

test('a separate recipe never takes the place of a recipe that a plan in the file uses', async () => {
  await importLibrary(file('Plan 1', [make('a', 'Chili')]))
  const both = file('Plan 1', [make('a', 'Chili')])
  both.recipes.push(make('c', 'Chili', ['beans']))
  expect(await importLibrary(both)).toEqual({ ...EMPTY, recipesAdded: 1, unchanged: 1 })
  expect(await db.recipes.get('a')).toMatchObject({ ingredients: [{ text: 'salt' }] })
  expect(await importLibrary(both)).toEqual({ ...EMPTY, unchanged: 2 })
})

test('"keep mine" also keeps plans, and adds the others', async () => {
  await importLibrary(file('Plan 1', [make('a', 'Chili')]))
  const one = file('Plan 1', [make('a', 'Chili', ['beans'])])
  const two = file('Plan 2', [make('b', 'Soup')])
  const both = { ...one, recipes: [...one.recipes, ...two.recipes], plans: [...one.plans, ...two.plans] }
  expect(await importLibrary(both)).toEqual({ conflicts: { plans: [ref('Plan 1')], recipes: [], canKeep: true } })
  expect(await importLibrary(both, 'keep')).toEqual({ ...EMPTY, added: ['Plan 2'], recipesAdded: 1, kept: ['Plan 1'] })
  expect(await stored()).toEqual({ Chili: 'salt', Soup: 'salt' })
})

test('a failed import leaves nothing behind', async () => {
  const fail = () => {
    throw new Error('disk full')
  }
  db.plans.hook('creating', fail)
  await expect(importLibrary(file('Plan 1', [make('a', 'Chili')]))).rejects.toThrow()
  db.plans.hook('creating').unsubscribe(fail)
  expect(await db.recipes.count()).toBe(0)
  const broken = file('Plan 1', [make('a', 'Chili')])
  broken.plans[0]!.meals.push(dinner(3, 'missing', { slot: 'lunch' }))
  await expect(importLibrary(broken)).rejects.toThrow(UserError)
  expect(await db.recipes.count()).toBe(0)
})

test('reads recipes without tags, and leaves out repeats', () => {
  const read = (tags?: string[]) => parseLibrary(JSON.stringify({ ...library, recipes: [{ ...recipe, tags }] })).recipes[0]!.tags
  expect(read()).toEqual([])
  expect(read(['Quick', ' quick ', '', 'beef'])).toEqual(['Quick', 'Beef'])
})

test('an overwrite replaces the tags with those in the file, spelled as the tags in use', async () => {
  await saveRecipe({ ...make('mine', 'Mine'), tags: ['QUICK'] }, 'mine')
  await saveRecipe({ ...make('chili', 'Chili'), tags: ['spicy'] }, 'chili')
  const tagged = parseLibrary(JSON.stringify({ ...library, plans: [], recipes: [{ ...recipe, tags: ['main', 'quick'] }] }))
  const answer = await importLibrary(tagged)
  if (!('conflicts' in answer)) throw new Error('No question was asked')
  await importLibrary(tagged, answer.conflicts)
  expect((await db.recipes.get('chili'))!.tags).toEqual(['Main', 'QUICK'])
  expect((await db.recipes.get('mine'))!.tags).toEqual(['QUICK'])
  expect(await importLibrary(tagged)).toEqual({ ...EMPTY, unchanged: 1 })
})

test('the order of tags is no difference', async () => {
  await saveRecipe({ ...make('chili', 'Chili'), tags: ['beef', 'main'] }, 'chili')
  const tagged = parseLibrary(JSON.stringify({ ...library, images: {}, plans: [], recipes: [{ ...recipe, tags: ['main', 'beef'] }] }))
  expect(await importLibrary(tagged)).toEqual({ ...EMPTY, unchanged: 1 })
})

test('says so when a file has the old format', () => {
  const old = { ...library, version: 1, ingredients: undefined, recipes: [{ ...recipe, ingredients: ['salt'], substitutions: [] }] }
  expect(() => parseLibrary(JSON.stringify(old))).toThrow('old format (version 1)')
})

test.each([
  ['another format', { ...library, format: 'other' }],
  ['a recipe without ingredients', { ...library, recipes: [{ ...recipe, ingredients: undefined }] }],
  ['ingredients as plain text', { ...library, recipes: [{ ...recipe, ingredients: ['salt'] }] }],
  ['an ingredient that is missing', { ...library, recipes: [{ ...recipe, ingredients: [{ text: 'salt', ingredientId: 'salt', substitutions: [] }] }] }],
  ['an amount without a number', { ...library, recipes: [{ ...recipe, ingredients: [{ text: 'salt', amount: { quantity: '1' }, substitutions: [] }] }] }],
  ['an unknown section', { ...library, ingredients: [{ id: 'salt', name: 'Salt', aliases: [], section: 'attic', isStaple: true }] }],
  ['an unsafe link', { ...library, recipes: [{ ...recipe, link: 'javascript:alert(1)' }] }],
  ['a remote picture', { ...library, images: { chili: 'https://example.com/a.png' } }],
  ['a plan without a name', { ...library, plans: [{ ...library.plans[0], name: ' ' }] }],
  ['two plans with one name', { ...library, plans: [library.plans[0], { ...library.plans[0], id: 'p2', name: 'plan 1' }] }],
  ['a meal without a recipe or text', { ...library, plans: [{ ...library.plans[0], meals: [{ kind: 'recipe', day: 0, slot: 'dinner' }] }] }],
  ['a plan without a collection', { ...library, plans: [{ ...library.plans[0], collectionId: undefined }] }],
  ['a newer version', { ...library, version: 4 }],
  ['an unknown day', { ...library, plans: [{ ...library.plans[0], meals: [dinner(7, 'chili')] }] }],
])('rejects %s', (_, data) => {
  expect(() => parseLibrary(JSON.stringify(data))).toThrow()
})

const ingredient = (id: string, name: string, aliases: string[] = []) => ({ id, name, aliases, section: 'dry' as const, isStaple: false })
const withIngredients = (...ids: string[]) => [{ ...recipe, ingredients: ids.map((id) => ({ text: id, ingredientId: id, substitutions: [{ text: id, ingredientId: id }] })) }]

test('ingredients match by id, name or alias, and keep their own name and choices', async () => {
  const own = [
    { ...ingredient('salt', 'My salt'), section: 'other' as const, isStaple: true }, ingredient('scallions', 'Scallions', ['green onions']), ingredient('mint', 'Mint', ['spearmint']),
  ]
  await db.ingredients.bulkPut(own)
  const next = file('Plan 1', withIngredients('salt', 'a', 'b', 'c'), {
    ingredients: [ingredient('salt', 'Salt'), ingredient('a', 'Green onion'), ingredient('b', 'Garden mint', ['Mint']), ingredient('c', 'Cumin')],
  })
  await importLibrary(next)
  expect((await db.ingredients.toArray()).sort((x, y) => (x.id < y.id ? -1 : 1))).toEqual([ingredient('c', 'Cumin'), own[2], own[0], own[1]])
  const { ingredients } = (await db.recipes.get('chili'))!
  expect(ingredients.map(({ ingredientId }) => ingredientId)).toEqual(['salt', 'scallions', 'mint', 'c'])
  expect(ingredients.map(({ substitutions }) => substitutions[0]!.ingredientId)).toEqual(['salt', 'scallions', 'mint', 'c'])
  expect(await importLibrary(next)).toEqual({ ...EMPTY, unchanged: 1 })
})

test('ingredients of recipes that were left out are not added', async () => {
  await importLibrary(file('Plan 1', [make('chili', 'Chili')]))
  const next = file('Plan 1', withIngredients('c'), { ingredients: [ingredient('c', 'Cumin')] })
  await importLibrary(next, 'keep')
  expect(await db.ingredients.count()).toBe(0)
})

const BOOK = { id: 'book', name: 'My Book' }
/** The same, with its plan in a collection. */
function fileIn(collection: Collection, name: string, recipes: Recipe[], id = `id of ${name}`): Library {
  const plain = file(name, recipes)
  return { ...plain, collections: [...plain.collections, collection], plans: plain.plans.map((plan) => ({ ...plan, id, collectionId: collection.id })) }
}
const places = async () => (await listContents()).filter(({ plans }) => plans.length).map(({ collection, plans }) => [collection.name, plans.map(({ name }) => name)])

const inBook = (library: Library): Library => ({ ...library, recipes: library.recipes.map((recipe) => ({ ...recipe, collectionId: 'book' })) })
const homes = async () => Object.fromEntries((await db.recipes.toArray()).map(({ id, collectionId }) => [id, collectionId]))

test('a recipe that was moved goes back with an overwrite', async () => {
  const next = inBook(fileIn(BOOK, 'Week 1', [make('a', 'Chili')]))
  await importLibrary(next)
  await db.recipes.update('a', { collectionId: 'saved' })
  const answer = await importLibrary(next)
  expect(answer).toMatchObject({ conflicts: { plans: [{ name: 'Week 1' }] } })
  await importLibrary(next, (answer as { conflicts: Conflicts }).conflicts)
  expect(await homes()).toEqual({ a: 'book' })
})

test('the order of other meals counts, and that of the rest does not', async () => {
  const at = (slot: 'dinner' | 'other', title: string) => ({ kind: 'text' as const, day: 0 as const, slot, title })
  const withMeals = (...meals: Plan['meals']): Library => ({ ...file('P', []), plans: [{ id: 'p', collectionId: 'saved', name: 'P', overview: '', meals }] })
  await importLibrary(withMeals(at('dinner', 'soup'), at('other', 'pie'), at('other', 'rice')))
  expect(await importLibrary(withMeals(at('other', 'pie'), at('dinner', 'soup'), at('other', 'rice')))).toEqual({ ...EMPTY, unchanged: 1 })
  expect(await importLibrary(withMeals(at('dinner', 'soup'), at('other', 'rice'), at('other', 'pie')))).toMatchObject({ conflicts: { plans: [{ id: 'p' }] } })
})

test('two collections can have a plan with the same name and id', async () => {
  await importLibrary(fileIn(BOOK, 'Week 1', [make('a', 'Chili')], 'w1'))
  const other = fileIn({ id: 'b2', name: 'Other Book' }, 'Week 1', [make('b', 'Soup')], 'w1')
  expect(await importLibrary(other)).toEqual({ ...EMPTY, added: ['Week 1'], collectionsAdded: ['Other Book'], recipesAdded: 1 })
  expect(await places()).toEqual([['My Book', ['Week 1']], ['Other Book', ['Week 1']]])
  expect(await importLibrary(other)).toEqual({ ...EMPTY, unchanged: 1 })
  // The one in "Saved" is neither of the two.
  expect(await importLibrary(file('Week 1', [make('c', 'Stew')]))).toMatchObject({ added: ['Week 1'] })
  expect(await places()).toEqual([['Saved', ['Week 1']], ['My Book', ['Week 1']], ['Other Book', ['Week 1']]])
})

test('an overwrite moves a plan back, and "keep mine" leaves it', async () => {
  const both = fileIn(BOOK, 'Week 1', [make('a', 'Chili')])
  await importLibrary(both)
  await saveCollection('Favorites', 'fav')
  await changePlan('id of Week 1', { collectionId: 'fav' })
  const conflicts = { plans: [{ ...ref('Week 1'), newCollection: 'My Book' }], recipes: [], canKeep: false }
  expect(await importLibrary(both)).toEqual({ conflicts })
  expect(await importLibrary(both, 'keep')).toEqual({ ...EMPTY, kept: ['Week 1'] })
  expect(await places()).toEqual([['Favorites', ['Week 1']]])
  await importLibrary(both, conflicts)
  expect(await places()).toEqual([['My Book', ['Week 1']]])
})

test('finds a plan with a new name by its id', async () => {
  await importLibrary(fileIn(BOOK, 'Week 1', [make('a', 'Chili')], 'w1'))
  const renamed = fileIn(BOOK, 'Easy week', [make('a', 'Chili')], 'w1')
  const conflicts = { plans: [{ id: 'w1', name: 'Week 1', newName: 'Easy week' }], recipes: [], canKeep: false }
  expect(await importLibrary(renamed)).toEqual({ conflicts })
  await importLibrary(renamed, conflicts)
  expect(await places()).toEqual([['My Book', ['Easy week']]])
})

test('collections match by id, then by name, and keep their own name', async () => {
  await saveCollection('Mine', 'book')
  await importLibrary(fileIn(BOOK, 'Week 1', [make('a', 'Chili')]))
  await importLibrary(fileIn({ id: 'x', name: ' mine' }, 'Week 2', [make('a', 'Chili')]))
  await importLibrary(fileIn({ id: 'y', name: 'SAVED' }, 'Week 3', [make('a', 'Chili')]))
  expect(await places()).toEqual([['Saved', ['Week 3']], ['Mine', ['Week 1', 'Week 2']]])
  expect(await db.collections.count()).toBe(2)
})

test('refuses files whose collections do not fit', () => {
  const read = (extra: object) => () => parseLibrary(JSON.stringify({ ...library, ...extra }))
  const plan = library.plans[0]!
  expect(read({ plans: [{ ...plan, collectionId: 'gone' }] })).toThrow('not in the file')
  expect(read({ recipes: [{ ...recipe, collectionId: 'gone' }] })).toThrow('not in the file')
  expect(read({ collections: [...library.collections, BOOK, BOOK] })).toThrow('for two')
  expect(read({ plans: [plan, { ...plan, id: 'p2' }] })).toThrow('two plans called “Plan 1”')
  expect(read({ collections: [...library.collections, BOOK], plans: [plan, { ...plan, id: 'p2', collectionId: 'book' }] })).not.toThrow()
})

test('says which value of a recipe is wrong', () => {
  const read = (change: object) => () => parseLibrary(JSON.stringify({ ...file('Plan 1', [make('a', 'Chili')]), recipes: [{ ...make('a', 'Chili'), ...change }] }))
  expect(read({ rating: 9.5, ratingNote: 'Good', activeMinutes: 20, servingsMax: 6, makes: '1 cup', description: 'Hot' })).not.toThrow()
  expect(read({ rating: 'great' })).toThrow('The rating of “Chili” must be a number from 0 to 10.')
  expect(read({ activeMinutes: '20' })).toThrow('active minutes of “Chili”')
  expect(read({ servingsMax: 1 })).toThrow('highest number of servings of “Chili”')
  expect(read({ ratingNote: 5 })).toThrow('rating note of “Chili” must be text')
  expect(read({ makes: ['x'] })).toThrow('yield of “Chili” must be text')
  expect(read({ description: null })).toThrow('description of “Chili” must be text')
  expect(read({ servings: 0 })).toThrow('servings above 0')
  expect(read({ link: 'javascript:alert(1)' })).toThrow('link of “Chili”')
  expect(read({ nutrition: { sodium: '20' } })).toThrow('Sodium in the nutrition of “Chili” must be a number, 0 or more.')
  expect(read({ nutrition: { totalFat: -1 } })).toThrow('Total fat in the nutrition of “Chili”')
  expect(read({ nutrition: 200 })).toThrow('nutrition of “Chili” can\'t be read')
  expect(read({ nutrition: { calories: 0, totalFat: 2.5 } })().recipes[0]!.nutrition).toEqual({ calories: 0, totalFat: 2.5 })
  // None of the values is known, which is the same as no nutrition.
  expect(read({ nutrition: {} })().recipes[0]!.nutrition).toBeUndefined()
})

test('an overwrite replaces the nutrition with that of the file', async () => {
  const chili = (nutrition?: object) => parseLibrary(JSON.stringify({ ...file('Plan 1', []), plans: [], recipes: [{ ...make('a', 'Chili'), nutrition }] }))
  await importLibrary(chili({ calories: 100, fiber: 3 }))
  expect(await importLibrary(chili({ calories: 100, fiber: 3 }))).toMatchObject({ unchanged: 1 })
  const asked = await importLibrary(chili({ calories: 120 }))
  expect(asked).toMatchObject({ conflicts: { recipes: [{ name: 'Chili' }] } })
  await importLibrary(chili({ calories: 120 }), { plans: [], recipes: [{ id: 'a', name: 'Chili' }] })
  expect((await db.recipes.get('a'))!.nutrition).toEqual({ calories: 120 })
})
