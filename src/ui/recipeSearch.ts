import { computed, type ComputedRef } from 'vue'
import { readAtHome } from '../data/home'
import { listRecipes } from '../data/recipes'
import { toDay } from '../domain/dates'
import { rankByHome, type AtHome, type HomeMatch } from '../domain/home'
import type { Recipe } from '../domain/recipe'
import { findRecipes } from '../domain/tags'
import { useLiveQuery } from './useLiveQuery'
import { useToday } from './useToday'

/** What people search and filter recipes by. */
export interface RecipeSearch {
  text: string
  tags: string[]
  collectionId: string
  /** Only recipes that can use something at home, the best ones first. */
  atHome: boolean
}

export interface FoundRecipe {
  recipe: Recipe
  /** What it can use. Only for a search by what is at home. */
  match?: HomeMatch
}

function find(recipes: Recipe[], home: AtHome, { text, tags, collectionId, atHome }: RecipeSearch, today: string): FoundRecipe[] {
  const found = findRecipes(recipes, text, tags, collectionId)
  return atHome ? rankByHome(found, home, today) : found.map((recipe) => ({ recipe }))
}

/** What a search finds now. */
export const readMatches = async (search: RecipeSearch): Promise<FoundRecipe[]> =>
  find(await listRecipes(), await readAtHome(), search, toDay(new Date()))

/** All recipes, and those that a search finds. Undefined until they are read. */
export function useRecipeSearch(search: () => RecipeSearch): { recipes: ComputedRef<Recipe[] | undefined>; matches: ComputedRef<FoundRecipe[] | undefined> } {
  const recipes = useLiveQuery(listRecipes)
  const home = useLiveQuery(readAtHome)
  const today = useToday()
  return {
    recipes: computed(() => recipes.value),
    matches: computed(() => recipes.value && home.value && find(recipes.value, home.value, search(), today.value)),
  }
}
