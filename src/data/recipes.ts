import type { PlanContent } from '../domain/meal'
import { byName } from '../domain/names'
import { cleanNutrition } from '../domain/nutrition'
import { findProblem, normalizeLink, type Recipe } from '../domain/recipe'
import { cleanTags } from '../domain/tags'
import { UserError } from '../domain/userError'
import { db } from './db'
import { applyChanges, type ListChanges } from './ingredients'

export type RecipeDraft = Omit<Recipe, 'id'>

/** All recipes by name. */
export const listRecipes = async (): Promise<Recipe[]> => (await db.recipes.toArray()).sort(byName)

export async function getRecipe(id: string): Promise<Recipe | null> {
  return (await db.recipes.get(id)) ?? null
}

/** Its picture as a data:image/ URL, if it has one. */
export const getPicture = async (recipeId: string): Promise<string | undefined> => (await db.recipeImages.get(recipeId))?.src

/**
 * Creates a recipe, or replaces the one with this id, with what it adds to the ingredient list. Returns its id. Throws a
 * UserError when something in it can't be right.
 */
export async function saveRecipe(draft: RecipeDraft, id: string = crypto.randomUUID(), changes?: ListChanges): Promise<string> {
  const problem = findProblem(draft)
  if (problem) throw new UserError(problem)
  await db.transaction('rw', db.recipes, db.ingredients, async () => {
    if (changes) await applyChanges(changes, draft)
    await db.recipes.put({ ...draft, name: draft.name.trim(), tags: cleanTags(draft.tags), nutrition: cleanNutrition(draft.nutrition), link: normalizeLink(draft.link)!, id })
  })
  return id
}

/** Deletes a recipe. Its meals stay, under the name that it had last. */
export async function deleteRecipe(id: string): Promise<void> {
  await db.transaction('rw', db.recipes, db.recipeImages, db.meals, db.plans, async () => {
    const recipe = await db.recipes.get(id)
    if (recipe) {
      const isOf = (meal: PlanContent) => meal.kind === 'recipe' && meal.recipeId === id
      const rename = (meal: PlanContent) => {
        if (meal.kind === 'recipe') meal.name = recipe.name
      }
      await db.meals.filter(isOf).modify(rename)
      await db.plans.filter(({ meals }) => meals.some(isOf)).modify(({ meals }) => meals.filter(isOf).forEach(rename))
    }
    await db.recipes.delete(id)
    await db.recipeImages.delete(id)
  })
}
