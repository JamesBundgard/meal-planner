import { expect, test } from 'vitest'
import { formatAmounts, formatQuantity } from '../ui/formatAmounts'
import { convertTo, stepFrom, toChosen, toParts, usualUnit } from './chosenAmount'
import { makeIngredient } from './ingredient'
import { IngredientIndex, readEntries, searchIngredients } from './ingredientIndex'
import { TIMES, toTotal, type Total } from './totals'

const up = (quantity: number | undefined, unit?: string) => stepFrom({ quantity, unit }, 1)?.quantity
const down = (quantity: number | undefined, unit?: string) => stepFrom({ quantity, unit }, -1)?.quantity

test('steps suit the unit and end on whole ones', () => {
  expect([up(2), up(2, 'can'), up(3, 'ounce'), up(1, 'cup'), up(1, 'pound'), up(100, 'gram'), up(1, 'liter')]).toEqual([3, 3, 4, 1.25, 1.25, 150, 1.25])
  expect([up(1 / 3, 'cup'), down(1 / 3, 'cup'), up(120, 'gram'), down(120, 'gram'), down(2.5)]).toEqual([0.5, 0.25, 150, 100, 2])
  // Added up in the browser, amounts are never quite whole.
  expect([up(0.1 + 0.2 + 0.7), down(2.0000001, 'can')]).toEqual([2, 1])
})

test('steps never go below the smallest one, and start from nothing', () => {
  expect([down(1), down(0.25, 'cup'), down(50, 'gram'), down(0.1, 'teaspoon'), down(undefined)]).toEqual(Array(5).fill(undefined))
  expect([up(undefined), up(undefined, 'cup'), up(undefined, 'gram')]).toEqual([1, 0.25, 50])
})

test('another unit keeps the amount where the two can be compared', () => {
  const convert = (quantity: number, unit: string, wanted: string, known?: Total[]) => {
    const { quantity: value, unit: name = '' } = convertTo({ quantity, unit }, wanted, known)
    return `${formatQuantity(value)} ${name}`.trim()
  }
  expect(convert(0.25, 'cup', 'tablespoon')).toBe('4 tablespoon')
  expect(convert(4, 'ounce', 'gram')).toBe('113 gram')
  expect(convert(24, 'ounce', 'pound')).toBe('1½ pound')
  expect(convert(1, 'cup', 'milliliter')).toBe('237 milliliter')
  expect(convert(237, 'milliliter', 'cup')).toBe('1 cup')
  expect(convert(12500, 'gram', 'kilogram')).toBe('12½ kilogram')
  // A teaspoon is less than an eighth of a cup, and still not nothing.
  expect(convert(1, 'teaspoon', 'cup')).toBe('0.02 cup')
  // Volume is no weight, and nobody knows how much is in a bag.
  expect(convert(2, 'cup', 'gram')).toBe('2 gram')
  expect(convert(3, '', 'bag')).toBe('3 bag')
  expect(convert(3, 'large', '')).toBe('3')
  // Recipes say how much is in a can of this one.
  const known = [toTotal({ quantity: 30, unit: 'ounce' }, { quantity: 2, unit: '15-ounce can' })]
  expect(convert(30, 'ounce', 'can', known)).toBe('2 can')
  expect(convert(3, 'can', 'ounce', known)).toBe('45 ounce')
})

test('a chosen amount shows in its own unit, and a planned one in the one that reads best', () => {
  const show = (quantity: number, unit?: string) => formatAmounts([toChosen({ quantity, ...(unit && { unit }) })])
  expect([show(4, 'tablespoon'), show(24, 'ounce'), show(12.3, 'pound'), show(10000, 'gram'), show(1.5, 'cup'), show(2, 'fluid ounce')])
    .toEqual(['4 tbsp', '24 oz', '12.3 lb', '10000 g', '1½ cups', '2 fl oz'])
  expect([show(3), show(2, 'can'), show(1, 'large head'), show(2, TIMES)]).toEqual(['3', '2 cans', '1 large head', '× 2'])
  expect(formatAmounts([toTotal({ quantity: 4, unit: 'tablespoon' })])).toBe('¼ cup')
})

test('planned amounts give the numbers and units that the list shows', () => {
  const parts = (...totals: Total[]) => toParts(totals)
  expect(parts(toTotal({ quantity: 24, unit: 'ounce' }), toTotal({ quantity: 1.2, unit: 'large' }), { amount: 0, unit: 'extra' })).toEqual([{ quantity: 1.5, unit: 'pound' }, { quantity: 2, unit: 'large' }])
  expect(parts(toTotal({ quantity: 333.33, unit: 'gram' }))).toEqual([{ quantity: 333, unit: 'gram' }])
})

const LIST = ['Milk', 'Coconut milk', 'Milk chocolate', 'Buttermilk', 'Tomatoes', 'Yellow onion', 'Asparagus'].map((name) => makeIngredient(name, new Set()))
LIST[5]!.aliases.push('onions')

test('a search finds names and other names, the best ones first', () => {
  const find = (text: string) => searchIngredients(LIST, text).map(({ name }) => name)
  expect(find(' MILK ')).toEqual(['Milk', 'Milk chocolate', 'Coconut milk', 'Buttermilk'])
  expect(find('milk coc')).toEqual(['Coconut milk'])
  expect(find('tomato')).toEqual(['Tomatoes'])
  expect(find('yellow onions')).toEqual(['Yellow onion'])
  expect(find('onion')).toEqual(['Yellow onion'])
  expect(find('as')).toEqual(['Asparagus'])
  expect(find('')).toEqual([])
  expect(find('soap')).toEqual([])
})

test('the unit that recipes use most comes first', () => {
  const list = ['Beans', 'Rice', 'Eggs', 'Zorbs'].map((name) => makeIngredient(name, new Set()))
  const recipe = (...lines: string[]) => ({ ingredients: lines.flatMap((line) => readEntries(line, new IngredientIndex(list))) })
  const recipes = [recipe('1 (15-ounce) can beans', '1 cup rice', '2 large eggs'), recipe('2 cups rice', '3 eggs'), recipe('1 pound rice', 'Zorbs')]
  expect(['beans', 'rice', 'eggs', 'zorbs', 'gone'].map((id) => usualUnit(recipes, id))).toEqual(['can', 'cup', '', '', ''])
})
