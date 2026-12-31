import { addDays } from '../domain/dates'
import { addMeal, checkPlaces, contentKey, inOrder, moveMeal as planMove, ofRecipe, withContent, withNames, type Meal, type MealChanges, type MealContent, type Place } from '../domain/meal'
import { totalCalories } from '../domain/nutrition'
import type { Recipe } from '../domain/recipe'
import { db } from './db'

/** Meals from the Monday `start` on, for one week. */
export const readWeek = (start: string): Promise<Meal[]> => db.meals.where('date').between(start, addDays(start, 6), true, true).toArray()

/** The same meals with the present names of their recipes. */
export async function withPresentNames(meals: Meal[]): Promise<Meal[]> {
  const recipes = await db.recipes.bulkGet(meals.map((meal) => (meal.kind === 'recipe' ? meal.recipeId : '')))
  return withNames(meals, new Map(recipes.flatMap((recipe) => (recipe ? [[recipe.id, recipe.name]] : []))))
}

export const listMeals = async (start: string): Promise<Meal[]> => (await withPresentNames(await readWeek(start))).sort(inOrder)

/** The meals of a week, with the calories of all their servings where those are known. */
export async function listMealsWithCalories(start: string): Promise<(Meal & { calories?: number })[]> {
  const meals = await listMeals(start)
  const recipes = await db.recipes.bulkGet(meals.map((meal) => (meal.kind === 'recipe' ? meal.recipeId : '')))
  return meals.map((meal, index) => {
    const recipe = recipes[index]
    return meal.kind === 'recipe' && recipe ? { ...meal, calories: totalCalories(recipe, meal.servings) } : meal
  })
}

/** Saves changes to meals. Throws when a day would have two breakfasts, lunches or dinners. Call it in a transaction. */
export async function writeMeals({ put, remove }: MealChanges): Promise<void> {
  await db.meals.bulkDelete(remove)
  await db.meals.bulkPut(put)
  for (const date of new Set(put.map((meal) => meal.date))) checkPlaces(await db.meals.where('date').equals(date).toArray())
}

/** Puts a recipe or typed text in a place. It replaces the meal that is there, except in "other", which it adds to. Returns the new meal. */
export async function putMeal(place: Place, what: Recipe | string, servings?: number): Promise<Meal | undefined> {
  const content: MealContent = typeof what === 'string' ? { kind: 'text', title: what.trim() } : ofRecipe(what, servings)
  if (content.kind === 'text' && !content.title) return undefined
  return db.transaction('rw', db.meals, async () => {
    const changes = addMeal(await db.meals.where('date').equals(place.date).toArray(), content, place)
    await writeMeals(changes)
    return changes.put[0]
  })
}

/**
 * Puts a recipe in place of a meal, wherever that is now, and returns the new meal. Does nothing when the meal is gone or
 * is no longer what it was: people have then decided something else.
 */
export async function replaceMeal(expected: Meal, recipe: Recipe): Promise<Meal | undefined> {
  return db.transaction('rw', db.meals, async () => {
    const meal = await db.meals.get(expected.id)
    if (!meal || contentKey(meal) !== contentKey(expected)) return undefined
    const changed = withContent(meal, ofRecipe(recipe))
    await db.meals.put(changed)
    return changed
  })
}

export async function setMealServings(id: string, servings: number): Promise<void> {
  await db.meals.where('id').equals(id).modify((meal) => {
    if (meal.kind === 'recipe') meal.servings = servings
  })
}

export async function removeMeal(id: string): Promise<void> {
  await db.meals.delete(id)
}

/** Moves a meal. If the new place is taken, the two meals swap. In "other" it comes last. */
export async function moveMeal(id: string, to: Place): Promise<void> {
  await db.transaction('rw', db.meals, async () => {
    const meal = await db.meals.get(id)
    if (meal) await writeMeals(planMove(await db.meals.where('date').anyOf([...new Set([meal.date, to.date])]).toArray(), id, to))
  })
}
