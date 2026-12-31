import { putMeal, replaceMeal } from '../data/meals'
import { listRecipes } from '../data/recipes'
import type { Meal, Place } from '../domain/meal'
import { pickRandom } from '../domain/random'
import type { Recipe } from '../domain/recipe'
import { findRecipes } from '../domain/tags'
import { formatWeekday } from './formatDates'
import { endMessage, message, say } from './message'
import { act } from './useAction'

/** What people search and filter recipes by. */
export interface RecipeSearch {
  text: string
  tags: string[]
  collectionId: string
}

const find = async ({ text, tags, collectionId }: RecipeSearch) => findRecipes(await listRecipes(), text, tags, collectionId)
const without = (recipes: Recipe[], id: string) => recipes.filter((recipe) => recipe.id !== id)

/** Plans a random recipe out of those that a search finds, and says which one. The message offers another one. */
export async function planRandomMeal(place: Place, search: RecipeSearch): Promise<void> {
  await act(async () => {
    const matches = await find(search)
    const recipe = pickRandom(matches)
    const meal = recipe && (await putMeal(place, recipe))
    if (meal) tell(meal, recipe, matches, search)
  })
}

function tell(meal: Meal, recipe: Recipe, matches: Recipe[], search: RecipeSearch): void {
  let isBusy = false
  async function rollAgain() {
    // A second tap before the first one is done would be about a meal that is on its way out.
    if (isBusy) return
    isBusy = true
    const shown = message.value
    await act(async () => {
      const found = await find(search)
      const next = pickRandom(without(found, recipe.id))
      const replaced = next && (await replaceMeal(meal, next))
      // People can have gone to another page in the meantime.
      if (message.value !== shown) return
      if (replaced) tell(replaced, next, found, search)
      else endMessage()
    })
    isBusy = false
  }
  const hasOthers = without(matches, recipe.id).length > 0
  say(`${formatWeekday(meal.date)} ${meal.slot}: ${recipe.name}`, hasOthers ? { icon: 'random', label: 'Pick another recipe', run: rollAgain } : undefined)
}
