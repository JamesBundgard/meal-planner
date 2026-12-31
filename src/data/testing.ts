import { SAVED } from '../domain/collection'
import type { PlanMeal } from '../domain/plan'
import { db } from './db'

/** For tests: the database as it is in a new browser. */
export async function reset(): Promise<void> {
  await Promise.all(db.tables.map((table) => table.clear()))
  await db.collections.put(SAVED)
}

let time = 0
/** For tests: an item that is only text, as people typed them before items had an ingredient. */
export const addText = (text: string) => db.typedItems.add({ id: crypto.randomUUID(), text, checked: false, createdAt: ++time })

/** For tests: a dinner of a plan. */
export const dinner = (day: number, recipeId: string, more: { slot?: PlanMeal['slot']; servings?: number } = {}): PlanMeal =>
  ({ kind: 'recipe', day: day as PlanMeal['day'], slot: 'dinner', recipeId, name: recipeId, ...more })
