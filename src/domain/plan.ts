import * as v from 'valibot'
import { addDays, DAY_INDEXES, dayIndex } from './dates'
import { addMeal, contentKey, contentOf, inOrder, isAt, mealSchema, ofRecipe, Servings, SLOTS, type Meal, type MealChanges, type MealContent } from './meal'
import { FilledText } from './names'
import type { Recipe } from './recipe'

/** Without servings, a recipe is for as many as it says itself. */
export const PlanMealSchema = mealSchema(v.optional(Servings), {
  /** Day 0 is the first day of the week. */
  day: v.picklist(DAY_INDEXES),
  slot: v.picklist(SLOTS),
})
export type PlanMeal = v.InferOutput<typeof PlanMealSchema>

/** A week's meals to use again. Its recipes can come from any collection. */
export const PlanSchema = v.object({
  id: v.pipe(v.string(), v.minLength(1)),
  /** The one collection that it is in. */
  collectionId: v.string(),
  name: FilledText,
  overview: v.string(),
  /** Those in "other" are in the order that people put them in. */
  meals: v.array(PlanMealSchema),
})
export type Plan = v.InferOutput<typeof PlanSchema>

/** The recipes that a plan needs. */
export function recipesOf({ meals }: Plan, recipes: Recipe[]): Set<Recipe> {
  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]))
  return new Set(meals.flatMap((meal) => (meal.kind === 'recipe' ? (byId.get(meal.recipeId) ?? []) : [])))
}

/** A plan's meals without recipes that were deleted. */
export const liveMeals = ({ meals }: Plan, recipeIds: { has(id: string): boolean }): PlanMeal[] =>
  meals.filter((meal) => meal.kind === 'text' || recipeIds.has(meal.recipeId))

/** The same for plans with the same meals. Their order only matters among the other meals of a day. */
export function mealsKey(meals: PlanMeal[]): string {
  const placeOf = (meal: PlanMeal) => (meal.slot === 'other' ? meals.filter(({ day, slot }) => day === meal.day && slot === 'other').indexOf(meal) : 0)
  return JSON.stringify(meals.map((meal) => JSON.stringify([meal.day, meal.slot, placeOf(meal), contentKey(meal)])).sort())
}

/** A week's meals for a plan. Only the name is left of a recipe that was deleted. */
export const toPlanMeals = (meals: Meal[], recipeIds: { has(id: string): boolean }): PlanMeal[] =>
  [...meals].sort(inOrder).map((meal) => ({
    ...(meal.kind === 'text' || recipeIds.has(meal.recipeId) ? contentOf(meal) : { kind: 'text' as const, title: meal.name }),
    day: dayIndex(meal.date),
    slot: meal.slot,
  }))

/** The meals of a week that a plan replaces. It adds to other meals, so those stay. */
export const replacedBy = (plan: Plan, week: Meal[], start: string): Meal[] =>
  week.filter((meal) => meal.slot !== 'other' && plan.meals.some(({ day, slot }) => isAt({ date: addDays(start, day), slot })(meal)))

/**
 * Fills a week from a plan. Places that the plan does not use stay as they are. Other meals are added, except those that
 * the day already has, so that using a plan twice does not double them.
 */
export function usePlan(plan: Plan, week: Meal[], start: string, recipes: ReadonlyMap<string, Recipe>): MealChanges {
  const isSame = (a: Meal, b: PlanMeal) => (a.kind === 'recipe' ? b.kind === 'recipe' && a.recipeId === b.recipeId : b.kind === 'text' && a.title === b.title)
  const there = week.filter(({ slot }) => slot === 'other')
  let meals = week
  for (const meal of liveMeals(plan, recipes)) {
    const date = addDays(start, meal.day)
    const same = meal.slot === 'other' ? there.findIndex((other) => other.date === date && isSame(other, meal)) : -1
    if (same >= 0) {
      there.splice(same, 1)
      continue
    }
    const content: MealContent = meal.kind === 'text' ? { kind: 'text', title: meal.title } : ofRecipe(recipes.get(meal.recipeId)!, meal.servings)
    const { put, remove } = addMeal(meals, content, { date, slot: meal.slot })
    meals = [...meals.filter(({ id }) => !remove.includes(id)), ...put]
  }
  return { put: meals.filter((meal) => !week.includes(meal)), remove: week.filter((meal) => !meals.includes(meal)).map(({ id }) => id) }
}
