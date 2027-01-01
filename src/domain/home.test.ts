import { expect, test } from 'vitest'
import { addDays, daysBetween } from './dates'
import { freshnessOf, joinHome, matchHome, rankByHome, urgencyOf, useByDay, type AtHome, type HomeItem } from './home'
import { makeIngredient } from './ingredient'
import { IngredientIndex, readEntries, readSubstitution } from './ingredientIndex'
import type { Section } from './sections'

const TODAY = '2026-12-31'
const ago = (days: number) => addDays(TODAY, -days)
const index = new IngredientIndex(
  (['Rice dry', 'Flour dry', 'Salt dry', 'Pepper dry', 'Zorb produce', 'Leeks produce', 'Shallots produce', 'Cod seafood', 'Yogurt dairy', 'Sour cream dairy'] as const).map((text) => {
    const at = text.lastIndexOf(' ')
    return { ...makeIngredient(text.slice(0, at), new Set()), section: text.slice(at + 1) as Section }
  }),
)
const item = (ingredientId: string, added = TODAY, expires?: string): HomeItem => ({ ingredientId, amounts: [], added, ...(expires && { expires }) })
const home = (...items: HomeItem[]): AtHome => ({ index, items: new Map(items.map((one) => [one.ingredientId, one])) })
/** A line can have what to use instead after "|". */
const recipe = (name: string, ...lines: string[]) => ({
  name,
  ingredients: lines.flatMap((line) => {
    const [text = '', ...swaps] = line.split('|')
    return readEntries(text, index).map((entry) => ({ ...entry, substitutions: swaps.map((swap) => readSubstitution(swap, index)) }))
  }),
})
const match = (one: ReturnType<typeof recipe>, ...items: HomeItem[]) => matchHome(one, home(...items), TODAY)

test('days between dates do not depend on the clock', () => {
  expect(daysBetween('2026-12-31', '2027-01-02')).toBe(2)
  expect(daysBetween('2027-03-14', '2027-03-13')).toBe(-1)
  // Over both changes of the clock.
  expect(daysBetween('2026-03-01', '2026-12-01')).toBe(275)
})

test('an expiration date warns three days ahead, and its own day is still in time', () => {
  const days = [-1, 0, 3, 4].map((left) => freshnessOf(item('rice', TODAY, addDays(TODAY, left)), TODAY))
  expect(days).toEqual(['expired', 'soon', 'soon', 'fine'])
  expect(freshnessOf(item('cod', ago(300)), TODAY)).toBe('fine')
})

test('time since it was bought counts a little more than time until it expires', () => {
  const inMonth = addDays(TODAY, 30)
  expect(urgencyOf(item('rice', TODAY, inMonth), 'dry', TODAY)).toBe(0)
  expect(urgencyOf(item('rice', ago(30), inMonth), 'dry', TODAY)).toBeCloseTo(0.6)
  expect(urgencyOf(item('rice', TODAY, TODAY), 'dry', TODAY)).toBeCloseTo(0.4)
  // More than a month old, or past its date, is no more than the most.
  expect(urgencyOf(item('rice', ago(400), ago(90)), 'dry', TODAY)).toBeCloseTo(1)
  expect(urgencyOf(item('rice', addDays(TODAY, 5), inMonth), 'dry', TODAY)).toBe(0)
})

test('without an expiration date, the store section says how long food keeps', () => {
  const urgency = (section: Section) => urgencyOf(item('x'), section, TODAY)
  expect(urgency('seafood')).toBeCloseTo(0.4 * (1 - 2 / 30))
  expect(['seafood', 'meat', 'prepared', 'bread', 'produce', 'dairy', 'frozen'].map((section) => urgency(section as Section))).toEqual(
    [...['seafood', 'meat', 'prepared', 'bread', 'produce', 'dairy', 'frozen'].map((section) => urgency(section as Section))].sort((a, b) => b - a))
  expect(urgency('dry')).toBe(0)
  expect(urgencyOf(item('x', TODAY, addDays(TODAY, 30)), 'seafood', TODAY)).toBe(0)
})

test('an expiration date comes before the guess of the store section', () => {
  expect(useByDay(item('cod', '2026-12-30'), 'seafood')).toBe('2027-01-01')
  expect(useByDay(item('cod', '2026-12-30', '2026-12-31'), 'seafood')).toBe('2026-12-31')
  expect(useByDay(item('cod', '2026-12-30', '2028-02-01'), 'seafood')).toBe('2028-02-01')
})

test('counts each ingredient once, without staples and water', () => {
  const soup = recipe('Soup', '2 cups rice', '1 cup rice', '1 zorb', '1 teaspoon salt', 'Pepper', '4 cups water', '1 blorp')
  expect(match(soup, item('rice'), item('salt'), item('pepper'))).toMatchObject({ used: [{ name: 'Rice' }], total: 3 })
  // Staples alone are no match.
  expect(match(soup, item('salt'))).toBeUndefined()
  expect(match(soup, item('flour'))).toBeUndefined()
})

test('a substitution counts for the ingredient that it replaces, once', () => {
  const pie = recipe('Pie', '2 leeks|3 shallots|1 zorb', '1 cup sour cream|1 cup yogurt', '1 cup flour')
  expect(match(pie, item('shallots'), item('zorb'))).toMatchObject({ used: [{ name: 'Shallots', insteadOf: 'Leeks' }], total: 3 })
  // It is not needed when the ingredient itself is there.
  expect(match(pie, item('leeks'), item('shallots'))).toMatchObject({ used: [{ id: 'leeks' }] })
  expect(match(pie, item('leeks'), item('shallots'))!.used[0]).not.toHaveProperty('insteadOf')
  // One thing can't be used for two, and the recipe needs the yogurt itself.
  const dip = recipe('Dip', '1 cup sour cream|1 cup yogurt', '1 cup yogurt', '2 leeks|1 cup yogurt')
  expect(match(dip, item('yogurt'))).toMatchObject({ used: [{ id: 'yogurt' }], total: 3 })
  // A staple is no match as a substitution either.
  expect(match(recipe('Cake', '1 cup flour|1 teaspoon salt'), item('salt'))).toBeUndefined()
})

test('recipes that use more come first, then what is most urgent, then the name', () => {
  const names = (...items: HomeItem[]) =>
    rankByHome([
      recipe('Zorb salad', '1 zorb'), recipe('Fish', '1 pound cod'), recipe('Bowl', '1 cup rice', '1 zorb'), recipe('Bread', '1 cup flour'), recipe('Another salad', '2 zorbs'),
    ], home(...items), TODAY).map(({ recipe: { name } }) => name)
  expect(names(item('rice'), item('zorb'), item('cod'))).toEqual(['Bowl', 'Fish', 'Another salad', 'Zorb salad'])
  // The zorb has been here longer than the fish.
  expect(names(item('zorb', ago(20)), item('cod'))).toEqual(['Another salad', 'Bowl', 'Zorb salad', 'Fish'])
  expect(names(item('zorb'), item('cod', TODAY, addDays(TODAY, 60)))).toEqual(['Another salad', 'Bowl', 'Zorb salad', 'Fish'])
  expect(names()).toEqual([])
})

test('the most urgent food is named first, and expired food still counts', () => {
  const bowl = recipe('Bowl', '1 cup rice', '1 zorb', '1 pound cod')
  expect(match(bowl, item('rice'), item('zorb', ago(3)), item('cod', ago(9), ago(1)))!.used).toEqual([
    { id: 'cod', name: 'Cod', isExpired: true }, { id: 'zorb', name: 'Zorb', isExpired: false }, { id: 'rice', name: 'Rice', isExpired: false },
  ])
})

test('ranks a large library in no time', () => {
  const list = Array.from({ length: 300 }, (_, number) => makeIngredient(`Food ${String.fromCharCode(97 + (number % 26))}${number}`, new Set()))
  const large: AtHome = { index: new IngredientIndex(list), items: new Map(list.slice(0, 200).map(({ id }) => [id, item(id)])) }
  const recipes = Array.from({ length: 140 }, (_, number) => ({
    name: `Recipe ${number}`, ingredients: Array.from({ length: 12 }, (_, line) => ({ text: 'x', ingredientId: list[(number * 7 + line * 5) % 300]!.id, substitutions: [] })),
  }))
  const start = performance.now()
  expect(rankByHome(recipes, large, TODAY).length).toBeGreaterThan(100)
  expect(performance.now() - start).toBeLessThan(200)
})

test('two items that turn out to be one add up, with the dates of the one to use first', () => {
  const a: HomeItem = { ingredientId: 'a', amounts: [{ quantity: 1, unit: 'cup' }, { quantity: 2 }], added: ago(5) }
  const b: HomeItem = { ingredientId: 'b', amounts: [{ quantity: 2, unit: 'cup' }], added: ago(1), expires: addDays(TODAY, 9) }
  expect(joinHome(a, b, 'b')).toEqual({ ingredientId: 'b', amounts: [{ quantity: 3, unit: 'cup' }, { quantity: 2 }], added: ago(5), expires: addDays(TODAY, 9) })
})
