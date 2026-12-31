import { ingredientKey, type Ingredient, type RecipeIngredient } from './ingredient'
import { nameIn, type IngredientIndex } from './ingredientIndex'
import { typedKey, keyText, type ItemKey } from './itemKey'
import { isWater } from './parseLine'
import { addAmounts, EXTRA, FRUIT, TIMES, toTotal, type Total } from './totals'

/** One thing to buy for a recipe. */
export interface Need {
  key: ItemKey
  name: string
  amounts: Total[]
  /** Worth knowing in the shop, such as "small" or "6- to 8-ounce". */
  notes: string[]
}

/** "lemon", "lime" or "orange" when an ingredient is one, also as "Lemons". */
const fruitOf = ({ id, name, aliases }: Ingredient): string | undefined => [id, ...[name, ...aliases].map(ingredientKey)].find((text) => text in FRUIT)

/** The number of lemons, limes or oranges for a recipe. Zest can come from fruit that is also used for juice or wedges. */
function countFruit(entries: RecipeIngredient[], [perJuice, perZest]: [number, number]): number {
  let whole = 0
  let juice = 0
  let zest = 0
  const hasWedges = entries.some(({ shop }) => shop?.hasWedges)
  for (const { amount, equivalent, shop } of entries) {
    const { amount: spoons, unit } = amount ? toTotal(amount) : { amount: 1, unit: '' }
    if (equivalent && !equivalent.unit) juice += equivalent.quantity
    else if (shop?.part === 'juice') juice += unit === 'tsp' ? spoons / perJuice : 1
    else if (shop?.part === 'zest') zest += unit === 'tsp' ? spoons / perZest : 1
    else if (shop?.part === 'wedges') juice += hasWedges ? 0 : 1
    else whole += amount?.quantity ?? 1
  }
  return whole + Math.max(juice, zest)
}

/** What to buy for a recipe. Water gives nothing. A line without an ingredient comes back as typed. */
export function readNeeds(entries: RecipeIngredient[], index: IngredientIndex): Need[] {
  const needs = new Map<string, Need>()
  const fruit = new Map<Need, { kind: string; entries: RecipeIngredient[] }>()
  for (const entry of entries) {
    const { text, ingredientId, amount, equivalent, shop = {} } = entry
    const ingredient = ingredientId ? index.byId.get(ingredientId) : undefined
    if (!ingredient && isWater(nameIn(text))) continue
    const key: ItemKey = ingredient ? { kind: 'ingredient', id: ingredient.id } : typedKey(text)
    const need = needs.get(keyText(key)) ?? { key, name: ingredient?.name ?? text, amounts: [], notes: [] }
    needs.set(keyText(key), need)
    if (!ingredient) {
      if (/[\d¼½¾⅓⅔⅛⅜⅝⅞]/.test(text)) addAmounts(need.amounts, [{ amount: 1, unit: TIMES }], 1)
      continue
    }
    need.notes.push(...(shop.notes ?? []).filter((note) => !need.notes.includes(note)))
    const kind = fruitOf(ingredient)
    if (kind) {
      fruit.set(need, { kind, entries: [...(fruit.get(need)?.entries ?? []), entry] })
      continue
    }
    if (shop.isIncluded) continue
    if (amount) addAmounts(need.amounts, [toTotal(amount, equivalent)], 1)
    if (shop.isExtra) addAmounts(need.amounts, [{ amount: 0, unit: EXTRA }], 1)
  }
  for (const [need, { kind, entries }] of fruit) addAmounts(need.amounts, [{ amount: countFruit(entries, FRUIT[kind]!), unit: '' }], 1)
  return [...needs.values()]
}
