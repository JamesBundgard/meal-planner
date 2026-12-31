import { expect, test } from 'vitest'
import { readLine } from '../domain/parseLine'
import { addAmounts, EXTRA, needsMore, toTotal, type Total } from '../domain/totals'
import { convertAmounts, formatAmounts, otherAmounts } from './formatAmounts'

const read = (line: string): Total[] => readLine(line).slice(0, 1).map(({ amount, equivalent }) => (amount ? toTotal(amount, equivalent) : { amount: 0, unit: EXTRA }))

function total(...lines: string[]): string {
  const amounts: Total[] = []
  for (const line of lines) addAmounts(amounts, read(line), 1)
  return formatAmounts(amounts)
}

test('adds up small amounts of spices', () => {
  expect(total('½ teaspoon ground cloves', '1 tablespoon ground cloves', '1 teaspoon ground cloves')).toBe('1½ tbsp')
  expect(total('Vinegar', '¼ cup vinegar')).toBe('¼ cup + extra')
  const third: Total[] = []
  addAmounts(third, read('¼ teaspoon cumin'), 5 / 3)
  expect(formatAmounts(third)).toBe('½ tsp')
})

test('adds up only units of the same kind', () => {
  expect(total('1 teaspoon malt syrup', '2 teaspoons malt syrup', '3 tablespoons malt syrup')).toBe('¼ cup')
  expect(total('8 ounces rigatoni', '1 pound rigatoni')).toBe('1½ lb')
  expect(total('500 g rice', '1 kg rice')).toBe('1½ kg')
  expect(total('1 cup rice', '1 pound rice')).toBe('1 cup + 1 lb')
  expect(total('1 (15-ounce) can corn', '2 (15-ounce) cans corn', '1 (28-ounce) can corn')).toBe('73 oz')
  expect(total('1 onion', '2 large onions')).toBe('1 + 2 large')
})

test('needs more only when more has to be bought', () => {
  const onions = (amount: number) => [{ amount, unit: '' }]
  expect(needsMore(onions(0.5), onions(1))).toBe(false)
  expect(needsMore(onions(1), onions(1.5))).toBe(true)
  expect(needsMore(onions(2), onions(1))).toBe(false)
  expect(needsMore(onions(2), [...onions(2), { amount: 16, unit: 'oz' }])).toBe(true)
})

const inOtherSystem = (line: string) => convertAmounts(read(line)).map(({ to }) => to).join(' + ')

test.each([
  ['1½ pounds beef', '680 g'],
  ['5 pounds potatoes', '2.25 kg'],
  ['1 ounce feta', '28 g'],
  ['1 cup rice', '240 ml'],
  ['2½ teaspoons cumin', '12.5 ml'],
  ['5 cups broth', '1.2 l'],
  ['8 fluid ounces cream', '240 ml'],
  ['8 fl oz cream', '240 ml'],
  ['500 g beef', '1.1 lb'],
  ['100 g feta', '3½ oz'],
  ['250 ml milk', '1 cup'],
  ['15 ml soy sauce', '1 tbsp'],
  ['5 ml vanilla', '1 tsp'],
  ['2 (15-ounce) cans chickpeas', '850 g'],
  ['4 (6- to 8-ounce) cod fillets', '905 g'],
  ['2 (400 g) cans chickpeas', '1.8 lb'],
  ['3 onions', ''],
  ['4 garlic cloves', ''],
  ['1 pinch saffron', ''],
  ['12 (6-inch) corn tortillas', ''],
])('%s in the other system is "%s"', (line, expected) => {
  expect(inOtherSystem(line)).toBe(expected)
})

test('exact amounts are not rounded up', () => {
  const amounts = [{ amount: 2 / 3, unit: '' }]
  expect(formatAmounts(amounts)).toBe('1')
  expect(formatAmounts(amounts, true)).toBe('⅔')
})

test('packages add up by weight, and say how many they are', () => {
  const cans: Total[] = []
  for (const line of ['1 (15-ounce) can corn', '2 (15-ounce) cans corn']) addAmounts(cans, read(line), 1)
  expect(formatAmounts(cans)).toBe('45 oz')
  expect(otherAmounts(cans)).toEqual([{ from: '45 oz', to: '3 (15-ounce) cans' }])
})

test('an equivalent is added up and scaled, but never for a part of the amount', () => {
  const chard: Total[] = []
  addAmounts(chard, read('5 ounces (5 cups) baby chard'), 2)
  addAmounts(chard, read('4 ounces (4 cups) baby chard'), 1)
  expect(otherAmounts(chard)).toEqual([{ from: '14 oz', to: '14 cups' }])
  addAmounts(chard, read('2 ounces baby chard'), 1)
  expect(formatAmounts(chard)).toBe('1 lb')
  expect(otherAmounts(chard)).toEqual([])
  addAmounts(chard, read('1 ounce (1 cup) baby chard'), 1)
  expect(otherAmounts(chard)).toEqual([])
})
