import { SAVED } from '../domain/collection'
import type { PlanMeal } from '../domain/plan'
import { db } from './db'

/** For tests: the database as it is in a new browser. */
export async function reset(): Promise<void> {
  await Promise.all(db.tables.map((table) => table.clear()))
  await db.collections.put(SAVED)
}

/** For tests: a dinner of a plan. */
export const dinner = (day: number, recipeId: string, more: { slot?: PlanMeal['slot']; servings?: number } = {}): PlanMeal =>
  ({ kind: 'recipe', day: day as PlanMeal['day'], slot: 'dinner', recipeId, name: recipeId, ...more })
