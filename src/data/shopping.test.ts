import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { makeIngredient } from '../domain/ingredient'
import { IngredientIndex, readEntries, readSubstitution } from '../domain/ingredientIndex'
import { typedKey, type ItemKey } from '../domain/itemKey'
import { readNeeds } from '../domain/needs'
import { scaleIngredient } from '../domain/scaleLine'
import { formatAmounts } from '../ui/formatAmounts'
import { db } from './db'
import { moveToHome } from './home'
import { listMeals, moveMeal, putMeal, removeMeal, setMealServings } from './meals'
import { deleteRecipe, saveRecipe } from './recipes'
import { listTyped, listWeeks, readDetails, restoreRemoved, setBought, setSection, setStaple, takeOff } from './shopping'
import { addText, reset } from './testing'

const WEEK = '2026-12-28'
const TUESDAY = '2026-12-29'

const LIST = ['Yellow onions', 'Ground beef', 'Corn tortillas', 'Salt', 'Lemon', 'Baby spinach', 'Chickpeas', 'Eggs'].map((name) => makeIngredient(name, new Set()))
LIST[0]!.aliases.push('onions')
const index = new IngredientIndex(LIST)

/** `swaps` go with the first line. */
async function recipe(id: string, lines: string[], servings = 4, swaps: string[] = []) {
  const ingredients = lines.flatMap((line) => readEntries(line, index))
  ingredients[0]!.substitutions = swaps.map((text) => readSubstitution(text, index))
  await saveRecipe({ name: id, collectionId: 'saved', servings, ingredients, steps: [], link: '', notes: '', tags: [] }, id)
}

async function plan(date: string, id: string) {
  await putMeal({ date, slot: 'dinner' }, (await db.recipes.get(id))!)
}

beforeEach(async () => {
  await reset()
  await db.ingredients.bulkPut(LIST)
  await recipe('Chili', ['2 onions, chopped', '1 pound ground beef', '1 teaspoon salt'])
  await recipe('Tacos', ['1 onion', '8 ounces ground beef', '12 corn tortillas', '½ teaspoon salt'])
  await plan(WEEK, 'Chili')
  await plan(TUESDAY, 'Tacos')
})

/** A short form of a key: an ingredient's id, or text after "typed:" or "missing:". */
const toKey = (text: string): ItemKey =>
  text.startsWith('typed:') ? typedKey(text.slice(6)) : text.startsWith('missing:') ? { kind: 'missing', recipeId: text.slice(8) } : { kind: 'ingredient', id: text }
const short = (key: ItemKey) => (key.kind === 'ingredient' ? key.id : key.kind === 'typed' ? `typed:${key.text}` : `missing:${key.recipeId}`)

const items = async (week = WEEK) => (await listWeeks(WEEK)).find((group) => group.week === week)?.items ?? []
const find = async (key: string) => (await items()).find((item) => short(item.key) === key)
const uses = async (week: string, key: string) => (await readDetails(week, toKey(key)))!.uses.map(({ recipe }) => recipe)
const tick = (key: string, on = true) => setBought(WEEK, toKey(key), on)
const take = (key: string) => takeOff(WEEK, toKey(key))
const idOf = async (date: string) => (await listMeals('2026-12-28')).concat(await listMeals('2027-01-04')).find((meal) => meal.date === date && meal.slot === 'dinner')!.id
const serve = async (servings: number) => setMealServings(await idOf(WEEK), servings)
const drop = async (date: string) => removeMeal(await idOf(date))
const amounts = async () =>
  Object.fromEntries((await items()).map(({ key, amounts, isStaple }) => [short(key), isStaple ? 'staple' : formatAmounts(amounts)]))

test('adds up the week, scaled per meal, with the recipes that need each item', async () => {
  await serve(8)
  await putMeal({ date: WEEK, slot: 'lunch' }, 'leftovers')
  expect(await amounts()).toEqual({ 'yellow-onions': '5', 'ground-beef': '2½ lb', 'corn-tortillas': '12', salt: 'staple' })
  expect(await uses(WEEK, 'yellow-onions')).toEqual(['Chili', 'Tacos'])
})

test('reading the list writes nothing', async () => {
  await tick('yellow-onions')
  await serve(8)
  const before = await db.purchases.toArray()
  expect(before).toHaveLength(1)
  await items()
  expect(await db.purchases.toArray()).toEqual(before)
})

test('the list leaves out what is no longer needed and leaves typed items and other weeks alone', async () => {
  await addText('Onions')
  await plan('2027-01-04', 'Tacos')
  await drop(TUESDAY)
  expect(await amounts()).toEqual({ 'yellow-onions': '2', 'ground-beef': '1 lb', salt: 'staple' })
  expect((await listTyped()).map(({ text }) => text)).toEqual(['Onions'])
  expect(await items('2027-01-04')).toHaveLength(4)
})

test('ticks stay except where more is needed than was bought', async () => {
  for (const key of ['yellow-onions', 'salt']) await tick(key)
  await serve(2)
  expect(await find('yellow-onions')).toMatchObject({ isChecked: true })
  // Back to what was bought: still enough.
  await serve(4)
  expect(await find('yellow-onions')).toMatchObject({ isChecked: true })
  await serve(8)
  expect(await find('yellow-onions')).toMatchObject({ isChecked: false })
})

test('a ticked staple stays ticked, because its amount does not matter', async () => {
  await tick('salt')
  await serve(8)
  expect(await find('salt')).toMatchObject({ isChecked: true })
})

test('removed items stay away until more is needed or they are shown again', async () => {
  await tick('yellow-onions')
  await tick('corn-tortillas')
  await moveToHome({ week: WEEK })
  expect(Object.keys(await amounts())).toEqual(['ground-beef', 'salt'])
  await serve(8)
  expect(await find('yellow-onions')).toMatchObject({ isChecked: false })
  expect(await find('corn-tortillas')).toBeUndefined()
  await restoreRemoved(WEEK)
  expect(await find('corn-tortillas')).toMatchObject({ isChecked: true })
})

test('remembers which items are staples', async () => {
  await setStaple(toKey('yellow-onions'), true)
  await setStaple(toKey('salt'), false)
  expect(await amounts()).toMatchObject({ 'yellow-onions': 'staple', salt: '1½ tsp' })
})

test('says so when a planned recipe was deleted', async () => {
  await deleteRecipe('Chili')
  expect(await find('missing:Chili')).toMatchObject({ name: 'Ingredients of a deleted recipe' })
  expect(await uses(WEEK, 'missing:Chili')).toEqual(['Chili'])
})

async function details(key: string) {
  const { uses, ...rest } = (await readDetails(WEEK, toKey(key)))!
  return { ...rest, uses: uses.map(({ recipe, servings, amounts }) => [recipe, servings, formatAmounts(amounts, true)]) }
}

test('details give each recipe its share and only its own substitutions', async () => {
  await recipe('Chili', ['2 onions, chopped', '1 pound ground beef'], 4, ['2 shallots (milder)'])
  await serve(2)
  expect(await details('yellow-onions')).toEqual({
    uses: [['Chili', 2, '1'], ['Tacos', 4, '1']],
    substitutions: [{ text: '1 shallot (milder)', recipe: 'Chili' }],
    notes: [],
  })
})

test('details name a recipe that was deleted', async () => {
  await deleteRecipe('Tacos')
  expect(await details('missing:Tacos')).toMatchObject({ uses: [['Tacos', undefined, '']] })
})

test('removing one item keeps it off the list until more is needed', async () => {
  await take('yellow-onions')
  expect(await find('yellow-onions')).toBeUndefined()
  await serve(8)
  expect(await find('yellow-onions')).toMatchObject({ isChecked: false })
})

test('remembers where an item is in the store, for later lists and typed items too', async () => {
  expect(await find('yellow-onions')).toMatchObject({ section: 'produce' })
  await setSection(toKey('yellow-onions'), 'frozen')
  await plan('2027-01-04', 'Tacos')
  await addText('2 onions')
  expect(await find('yellow-onions')).toMatchObject({ section: 'frozen' })
  expect((await items('2027-01-04')).find(({ key }) => short(key) === 'yellow-onions')).toMatchObject({ section: 'frozen' })
  expect(await listTyped()).toMatchObject([{ text: '2 onions', section: 'frozen' }])
  // A staple keeps its section for when it is no longer one.
  await setStaple(toKey('salt'), false)
  expect(await find('salt')).toMatchObject({ isStaple: false, section: 'dry' })
})

test('lines without an ingredient are on the list as typed', async () => {
  await recipe('Chili', ['2 zorbs, chopped', '1 onion', 'Zorb leaves', '2 cups warm water'])
  await serve(8)
  expect(await find('typed:2 zorbs, chopped')).toMatchObject({ name: '2 zorbs, chopped', section: 'other', amounts: [{ amount: 2, unit: 'times' }] })
  expect(Object.keys(await amounts()).filter((key) => key.startsWith('typed:'))).toEqual(['typed:2 zorbs, chopped', 'typed:zorb leaves'])
  await setSection(toKey('typed:2 zorbs, chopped'), 'produce')
  await addText('1 zorb')
  expect(await listTyped()).toMatchObject([{ section: 'produce' }])
})

test('fruit counts by recipe: zest and juice can come from one, wedges can’t', async () => {
  const count = async (...lines: string[]) => {
    await recipe('Chili', lines)
    return (await amounts()).lemon
  }
  expect(await count('2½ teaspoons grated lemon zest plus 2 tablespoons juice')).toBe('1')
  expect(await count('2½ teaspoons grated lemon zest', '5 tablespoons lemon juice')).toBe('2')
  expect(await count('⅓ cup lemon juice (2 lemons)')).toBe('2')
  expect(await count('½ tablespoon lemon juice, plus lemon wedges for garnish')).toBe('2')
  expect(await count('Lemon wedges for garnish')).toBe('1')
})

test('a pinch adds nothing, and extra does', async () => {
  await recipe('Chili', ['Pinch salt', '¼ teaspoon salt'])
  await setStaple(toKey('salt'), false)
  expect(await amounts()).toMatchObject({ salt: '¾ tsp' })
  await recipe('Chili', ['¼ teaspoon salt, plus extra for serving'])
  expect(await amounts()).toMatchObject({ salt: '¾ tsp + extra' })
})

test('changes back and forth bring a tick back', async () => {
  await tick('yellow-onions')
  await take('corn-tortillas')
  await serve(8)
  expect(await find('yellow-onions')).toMatchObject({ isChecked: false })
  await serve(4)
  expect(await find('yellow-onions')).toMatchObject({ isChecked: true })
  // Nothing needs either item for a moment.
  for (const date of [WEEK, TUESDAY]) await drop(date)
  expect(await listWeeks(WEEK)).toEqual([])
  await moveToHome({ week: WEEK })
  await plan(WEEK, 'Chili')
  await plan(TUESDAY, 'Tacos')
  expect(await find('yellow-onions')).toMatchObject({ isChecked: true })
  expect(await find('ground-beef')).toMatchObject({ isChecked: false })
  expect(await find('corn-tortillas')).toBeUndefined()
})

test('unticking an item forgets that it was bought', async () => {
  await tick('yellow-onions')
  await serve(2)
  await tick('yellow-onions', false)
  expect(await find('yellow-onions')).toMatchObject({ isChecked: false })
})

test('an item that comes back because more is needed can be ticked and taken off again', async () => {
  await take('yellow-onions')
  await serve(8)
  await tick('yellow-onions')
  expect(await find('yellow-onions')).toMatchObject({ isChecked: true })
  await serve(12)
  await take('yellow-onions')
  expect(await find('yellow-onions')).toBeUndefined()
})

test('every week from this one on has its own list and its own ticks', async () => {
  await plan('2026-12-22', 'Tacos')
  await plan('2027-01-05', 'Tacos')
  expect((await listWeeks(WEEK)).map(({ week }) => week)).toEqual([WEEK, '2027-01-04'])
  await tick('yellow-onions')
  const ticked = await items()
  await moveMeal(await idOf('2027-01-05'), { date: '2027-01-06', slot: 'lunch' })
  await putMeal({ date: '2027-01-07', slot: 'dinner' }, (await db.recipes.get('Chili'))!)
  expect(await items()).toEqual(ticked)
  expect(await uses('2027-01-04', 'yellow-onions')).toEqual(['Tacos', 'Chili'])
  // A week later the first list is over.
  expect((await listWeeks('2027-01-04')).map(({ week }) => week)).toEqual(['2027-01-04'])
})

test('changes made at the same time all count', async () => {
  await Promise.all([serve(12), tick('salt'), plan('2026-12-30', 'Tacos'), addText('Milk'), drop(TUESDAY)])
  expect(await amounts()).toEqual({ 'yellow-onions': '7', 'ground-beef': '3½ lb', 'corn-tortillas': '12', salt: 'staple' })
  expect(await find('salt')).toMatchObject({ isChecked: true })
})

test('other meals count, each with its servings, also with the same recipe twice on a day', async () => {
  const chili = (await db.recipes.get('Chili'))!
  await putMeal({ date: WEEK, slot: 'other' }, chili, 2)
  await putMeal({ date: WEEK, slot: 'other' }, chili, 4)
  await putMeal({ date: WEEK, slot: 'other' }, 'fruit')
  expect(await amounts()).toMatchObject({ 'ground-beef': '3 lb' })
  expect((await readDetails(WEEK, toKey('ground-beef')))!.uses).toMatchObject([{ recipe: 'Chili', servings: 10 }, { recipe: 'Tacos', servings: 4 }])
})

test('two recipes with one name stay apart in the details', async () => {
  const rice = async (id: string, line: string) =>
    saveRecipe({ name: 'Pilaf', collectionId: 'saved', servings: 4, ingredients: readEntries(line, index), steps: [], link: '', notes: '', tags: [] }, id)
  await rice('a', '1 pound ground beef')
  await rice('b', '3 pounds ground beef')
  await plan(WEEK, 'a')
  await plan(TUESDAY, 'b')
  await putMeal({ date: '2026-12-30', slot: 'dinner' }, (await db.recipes.get('b'))!, 2)
  const beef = (await find('ground-beef'))!
  expect(formatAmounts(beef.amounts)).toBe('5½ lb')
  expect((await readDetails(WEEK, beef.key))!.uses.map(({ recipe, recipeId, servings, amounts }) => [recipe, recipeId, servings, formatAmounts(amounts)])).toEqual([
    ['Pilaf', 'a', 4, '1 lb'],
    ['Pilaf', 'b', 6, '4½ lb'],
  ])
})

test('a line with another amount changes the recipe page and the list alike', async () => {
  const chili = (await db.recipes.get('Chili'))!
  const [changed] = readEntries(chili.ingredients[1]!.text.replace('1 pound', '3 pounds'), index)
  await saveRecipe({ ...chili, ingredients: [chili.ingredients[0]!, changed!, chili.ingredients[2]!] }, 'Chili')
  await drop(TUESDAY)
  await serve(8)
  expect(scaleIngredient((await db.recipes.get('Chili'))!.ingredients[1]!.text, 2)).toBe('6 pounds ground beef')
  expect((await amounts())['ground-beef']).toBe('6 lb')
})

test('lemons count as fruit whatever the ingredient is called', async () => {
  const entries = (list: IngredientIndex) => readEntries('2½ teaspoons grated lemon zest plus 2 tablespoons juice', list)
  for (const [name, aliases] of [['Lemons', []], ['Unwaxed lemons', ['lemon']]] as const) {
    const list = new IngredientIndex([{ ...makeIngredient(name, new Set()), id: 'x', aliases: [...aliases] }])
    expect(formatAmounts(readNeeds(entries(list), list)[0]!.amounts)).toBe('1')
  }
  const other = new IngredientIndex([{ ...makeIngredient('Lemonade', new Set()), id: 'x' }])
  expect(formatAmounts(readNeeds(readEntries('2 cups lemonade', other), other)[0]!.amounts)).toBe('2 cups')
})
