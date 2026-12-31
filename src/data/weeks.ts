import type { Table } from 'dexie'
import { addDays } from '../domain/dates'
import { IngredientIndex } from '../domain/ingredientIndex'
import type { Meal } from '../domain/meal'
import { collectNeeds, isSameNeed, withOwnAmounts, type WeekNeed } from '../domain/shoppingList'
import { db } from './db'

/** Meals from the Monday `start` on, for one week. */
export const readWeek = (start: string): Promise<Meal[]> => db.meals.where('date').between(start, addDays(start, 6), true, true).toArray()

/** What a week's meals need, by keyText. */
async function readPlanned(week: string): Promise<Map<string, WeekNeed>> {
  const meals = await readWeek(week)
  const recipes = await db.recipes.bulkGet([...new Set(meals.flatMap((meal) => (meal.kind === 'recipe' ? meal.recipeId : [])))])
  return collectNeeds(meals, new Map(recipes.flatMap((recipe) => (recipe ? [[recipe.id, recipe]] : []))), new IngredientIndex(await db.ingredients.toArray()))
}

/** The same with the amounts that people chose in place of the planned ones. */
export const readNeedsOf = async (week: string): Promise<Map<string, WeekNeed>> =>
  withOwnAmounts(await readPlanned(week), await db.ownAmounts.where('week').equals(week).toArray())

/** The tables that say what a week needs. */
export const NEED_TABLES: Table[] = [db.meals, db.recipes, db.ingredients, db.ownAmounts]

/**
 * Everything that changes meals or recipes goes through here, in one transaction with `also`. Amounts that people chose
 * for a week go when its meals need something else than before. A move within the week changes nothing, so they stay then.
 */
export function changePlanned<T>(change: () => Promise<T>, also: Table[] = []): Promise<T> {
  return db.transaction('rw', [...NEED_TABLES, ...also], async () => {
    const weeks = [...new Set((await db.ownAmounts.toArray()).map(({ week }) => week))]
    const before = await Promise.all(weeks.map(readPlanned))
    const result = await change()
    for (const [index, week] of weeks.entries()) {
      if (!isSameNeed(before[index]!, await readPlanned(week))) await db.ownAmounts.where('week').equals(week).delete()
    }
    return result
  })
}
