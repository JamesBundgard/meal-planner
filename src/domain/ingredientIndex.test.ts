import { expect, test } from 'vitest'
import { amountText } from '../ui/formatAmounts'
import { makeIngredient } from './ingredient'
import { IngredientIndex, isUnmatched, readEntries, readSubstitution } from './ingredientIndex'
import { readLine } from './parseLine'

const show = (line: string) =>
  readLine(line).map(({ name, amount, equivalent, preparation }) =>
    [amount && amountText(amount), equivalent && `= ${amountText(equivalent)}`, name, preparation && `(${preparation})`].filter(Boolean).join(' '))

test.each([
  ['1 onion, cut in rings', ['1 onion (cut in rings)']],
  ['9 garlic cloves, crushed', ['9 cloves garlic (crushed)']],
  ['Salt', ['Salt']],
  ['Salt and pepper to taste', ['Salt (to taste)', 'Pepper (to taste)']],
  ['2 cups', ['2 cups']],
  // An equivalent is an amount too.
  ['7 ounces (7 cups) baby kale', ['7 ounces = 7 cups baby kale']],
  ['9 ounces gouda cheese, cubed (2 cups), divided', ['9 ounces = 2 cups gouda cheese (cubed, divided)']],
  ['¾ cup lemon juice (5 lemons)', ['¾ cup = 5 lemon (juice)']],
  ['6 ounces gouda cheese, 2 ounces cubed (½ cup) and 4 ounces grated (1 cup)', ['6 ounces gouda cheese (2 ounces cubed (½ cup) and 4 ounces grated (1 cup))']],
  // Packages count by weight, and pieces stay pieces.
  ['3 (15-ounce) cans lentils, drained', ['45 ounces = 3 15-ounce cans lentils (drained)']],
  ['1 (12.5-ounce) can plum tomatoes', ['12½ ounces = 1 12.5-ounce can plum tomatoes']],
  ['5 (6-8 oz) boneless, skinless duck breasts, scored', ['5 = 40 ounces boneless, skinless duck breasts (6- to 8-ounce, scored)']],
  ['3 parsnips (5 ounces each), sliced', ['3 = 15 ounces parsnips (sliced)']],
  ['10–15 (5-inch) rice pancakes, warmed', ['15 rice pancakes (5-inch, warmed)']],
  ['1 large head cabbage (5 pounds), shredded', ['1 large head = 5 pounds cabbage (shredded)']],
  // A pinch is no amount.
  ['Pinch ground cloves', ['ground cloves']],
  ['Pinch plus ⅔ teaspoon nutmeg, divided', ['⅔ teaspoon nutmeg (divided)']],
  // Two amounts in one line.
  ['1 tablespoon plus ½ cup chopped fresh mint', ['9 tablespoons fresh mint (chopped)']],
  ['¾ plus ⅛ teaspoon turmeric paste', ['⅞ teaspoon turmeric paste']],
  ['5 teaspoons grated lemon zest plus 7 tablespoons juice', ['5 teaspoons lemon (grated zest)', '7 tablespoons lemon (juice)']],
  ['5 ounces gouda cheese, grated (1½ cups), plus extra for serving', ['5 ounces = 1½ cups gouda cheese (grated, plus extra for serving)']],
])('reads %s', (line, expected) => {
  expect(show(line)).toEqual(expected)
})

const list = ['Yellow onions', 'Red potatoes', 'Salt', 'Shallot'].map((name) => makeIngredient(name, new Set()))
list[0]!.aliases.push('onion')
const index = new IngredientIndex(list)

test('a typed line finds its ingredient by name or alias, in the singular or plural', () => {
  expect(readEntries('2 onions, chopped', index)).toEqual([
    { text: '2 onions, chopped', ingredientId: 'yellow-onions', amount: { quantity: 2 }, preparation: 'chopped', substitutions: [] },
  ])
  expect(readEntries('1 yellow onion', index)[0]).toMatchObject({ ingredientId: 'yellow-onions' })
  expect(readEntries('1 pound red potato', index)[0]).toMatchObject({ ingredientId: 'red-potatoes' })
})

test('only lines about something to buy are unmatched', () => {
  expect(readEntries('1 zorb', index).map(isUnmatched)).toEqual([true])
  expect(readEntries('7 cups boiling water', index).map(isUnmatched)).toEqual([false])
  expect(readEntries('Salt', index).map(isUnmatched)).toEqual([false])
})

test('reads a substitution with its amount and note', () => {
  expect(readSubstitution('5 shallots, sliced (milder)', index)).toEqual({ text: '5 shallots, sliced', ingredientId: 'shallot', amount: { quantity: 5 }, note: 'milder' })
  expect(readSubstitution('basil', index)).toEqual({ text: 'basil' })
})

test('new ingredients get their own id and usual choices', () => {
  expect(makeIngredient('  crème fraîche ', new Set())).toEqual({ id: 'creme-fraiche', name: 'Crème fraîche', aliases: [], section: 'dairy', isStaple: false })
  expect(makeIngredient('Salt', new Set(['salt', 'salt-2']))).toMatchObject({ id: 'salt-3', isStaple: true })
})

test('a line keeps what its words mean in the shop, and only then', () => {
  const shop = (line: string) => readEntries(line, index).map((entry) => entry.shop)
  expect(shop('2 onions, chopped')).toEqual([undefined])
  expect(shop('4 (6-8 oz) red potatoes, halved')).toEqual([{ notes: ['6- to 8-ounce'] }])
  expect(shop('5 teaspoons grated lemon zest plus 7 tablespoons juice')).toEqual([{ part: 'zest' }, { part: 'juice' }])
  expect(shop('Lemon wedges for garnish')).toMatchObject([{ part: 'wedges' }])
  expect(shop('¼ teaspoon salt, plus extra for serving')).toMatchObject([{ isExtra: true }])
  expect(shop('Salt')).toEqual([{ isExtra: true }])
  expect(shop('Pinch salt')).toEqual([undefined])
})
