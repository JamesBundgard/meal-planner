import { expect, test } from 'vitest'
import { changeLine, mainAmount, type LineChange } from './editLine'
import { makeIngredient } from './ingredient'
import { IngredientIndex, readEntries } from './ingredientIndex'
import type { Amount } from './units'

const index = new IngredientIndex(['Onion', 'Rice', 'Lentils', 'Shallot', 'Lime'].map((name) => makeIngredient(name, new Set())))
const read = (line: string) => readEntries(line, index)[0]!

function change(line: string, changes: Partial<LineChange>) {
  const entry = read(line)
  return changeLine(entry, {
    amount: mainAmount(entry), ingredient: index.byId.get(entry.ingredientId!), preparation: entry.preparation, substitutions: entry.substitutions, ...changes,
  })
}
const amount = (quantity: number, unit?: string): Amount => ({ quantity, ...(unit && { unit }) })

test.each([
  ['1 onion, chopped', amount(2), '2 onions, chopped'],
  ['2-3 onions', amount(4), '4 onions'],
  ['1 cup rice', amount(1.5, 'cup'), '1½ cups rice'],
  ['2 tablespoons rice', amount(0.25, 'cup'), '¼ cup rice'],
  ['1 cup rice', amount(12.3, 'gram'), '12.3 grams rice'],
  ['Rice', amount(2, 'cup'), '2 cups rice'],
  ['1 cup rice, rinsed', undefined, 'rice, rinsed'],
  ['2 (15-ounce) cans lentils, drained', amount(3, '15-ounce can'), '3 (15-ounce) cans lentils, drained'],
  ['2 (15-ounce) cans lentils, drained', amount(12, 'ounce'), '12 ounces lentils, drained'],
  // What is known in another way grows along.
  ['10 ounces (2 cups) rice, rinsed', amount(20, 'ounce'), '20 ounces (4 cups) rice, rinsed'],
  ['3 cups lime juice (30 limes)', amount(6, 'cup'), '6 cups lime juice (60 limes)'],
  ['1 tablespoon plus ½ cup chopped onion', amount(10, 'tablespoon'), '10 tablespoons onion, chopped'],
])('%s with another amount', (line, wanted, expected) => {
  const changed = change(line, { amount: wanted })
  expect(changed.text).toBe(expected)
  expect(mainAmount(changed)).toEqual(wanted)
  // The list and the page say the same: reading the new text gives the new line.
  expect(read(expected)).toMatchObject({ ingredientId: changed.ingredientId, ...(changed.amount && { amount: changed.amount }) })
})

test('the text follows a new name or preparation, and keeps the rest', () => {
  expect(change('2 onions, chopped', { name: 'Shallot', ingredient: index.find('shallot') })).toMatchObject({ text: '2 shallots, chopped', ingredientId: 'shallot', amount: { quantity: 2 } })
  expect(change('1 cup rice, rinsed', { preparation: 'cooked' }).text).toBe('1 cup rice, cooked')
  expect(change('1 cup rice, rinsed', { preparation: undefined })).toEqual(read('1 cup rice'))
  expect(change('1 cup rice', { preparation: 'cooked' }).text).toBe('1 cup rice, cooked')
  expect(change('1 cup chopped onion', { preparation: 'sliced' }).text).toBe('1 cup sliced onion')
})

test('a line without a change is exactly the same', () => {
  for (const line of ['Pinch rice', '2-3 onions, to taste', '1 cup plus 3 teaspoons rice, in turns', '3 cups lime juice (30 limes, in a jug)']) {
    const entry = { ...read(line), text: ` ${line}` }
    expect(change(line, {})).toEqual(read(line))
    expect(JSON.stringify(changeLine(entry, { amount: mainAmount(entry), ingredient: index.byId.get(entry.ingredientId!), preparation: entry.preparation, substitutions: [] }))).toBe(JSON.stringify(entry))
  }
})
