import { expect, test } from 'vitest'
import { measureOf, parseAmount, unitNamed } from './units'

test.each([
  ['2 cups rice', 2, 'cup', 'rice'],
  ['500g flour', 500, 'gram', 'flour'],
  ['1 1/2 tbsp. olive oil', 1.5, 'tablespoon', 'olive oil'],
  ['1½ cups of milk', 1.5, 'cup', 'milk'],
  ['½ lemon', 0.5, undefined, 'lemon'],
  ['0,5 l cream', 0.5, 'liter', 'cream'],
  ['3 large eggs', 3, undefined, 'large eggs'],
  ['2 cloves', 2, 'clove', ''],
])('reads %s', (text, amount, unit, rest) => {
  const read = parseAmount(text)!
  expect([read.amount, read.unit, read.rest, read.maxAmount]).toEqual([amount, unit, rest, undefined])
})

test('reads ranges', () => {
  expect(parseAmount('2-3 onions')).toMatchObject({ amount: 2, maxAmount: 3, rest: 'onions' })
  expect(parseAmount('2 to 3 onions')).toMatchObject({ amount: 2, maxAmount: 3, rest: 'onions' })
})

test('text without an amount in front has none', () => {
  for (const text of ['salt', '1/0 onions', '', '2-inch pieces']) expect(parseAmount(text)).toBeUndefined()
})

test('every spelling of a unit means the same one', () => {
  for (const word of ['tbsp', 'Tablespoons', 'tablespoon']) expect(unitNamed(word)).toBe('tablespoon')
  for (const word of ['lb', 'lbs', 'pounds']) expect(measureOf(word)).toMatchObject({ base: 'oz', factor: 16 })
  expect(unitNamed('onion')).toBeUndefined()
})
