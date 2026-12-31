import { IngredientIndex } from '../domain/ingredientIndex'
import { keyText, type ItemKey } from '../domain/itemKey'
import { collectNeeds, type Purchase, type WeekNeed } from '../domain/shoppingList'
import { db, type StoredPurchase } from './db'
import { readWeek } from './meals'

/** The same on every device, so that two that tick one item don't make two of it. */
export const purchaseId = (week: string, key: ItemKey): string => `${week}:${keyText(key)}`

export const toStored = (week: string, purchase: Purchase): StoredPurchase => ({ ...purchase, week, id: purchaseId(week, purchase.key) })

/** What a week's meals need, by keyText. */
export async function readNeedsOf(week: string): Promise<Map<string, WeekNeed>> {
  const recipes = new Map((await db.recipes.toArray()).map((recipe) => [recipe.id, recipe]))
  return collectNeeds(await readWeek(week), recipes, new IngredientIndex(await db.ingredients.toArray()))
}
