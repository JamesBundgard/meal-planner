import { SAVED } from './collection'
import type { RecipeIngredient } from './ingredient'
import { typedKey, type ItemKey } from './itemKey'
import { withShop } from './shop'
import { toBought } from './shoppingList'
import type { Total } from './totals'

/*
 * TEMPORARY: reads library files of version 2, from before December 2026. Once every export has been made again, this
 * file, its test and the one line in libraryFile.ts that calls it can go.
 */

interface OldMeal { id: string; date: string; slot: string; order?: number; title?: string; recipeId?: string; servings?: number }
interface OldPlanMeal { day: number; slot: string; title?: string; recipeId?: string; servings?: number }
interface OldRecipe { id: string; collectionId?: string; name: string; servings: number; ingredients: RecipeIngredient[] }
interface OldItem {
  id: string
  name: string
  checked: boolean
  createdAt: number
  planned?: { key: string; amounts: Total[]; bought?: Total[]; removed?: boolean }
}
interface OldLibrary {
  recipes: OldRecipe[]
  collections?: { id: string; name: string }[]
  plans: { collectionId?: string; meals: OldPlanMeal[] }[]
  weeks?: { start: string; meals: OldMeal[]; items: OldItem[] }[]
  typedItems?: OldItem[]
  staples?: { key: string; staple: boolean }[]
  sections?: { key: string; section: string }[]
}

/** Keys were the ingredient's id, or text after "typed:" or "missing:". */
function toKey(key: string): ItemKey {
  if (key.startsWith('typed:')) return typedKey(key.slice('typed:'.length))
  return key.startsWith('missing:') ? { kind: 'missing', recipeId: key.slice('missing:'.length) } : { kind: 'ingredient', id: key }
}

/** Ticked items without `bought` were ticked for the amounts that they had. The other items follow from the meals. */
function toPurchase({ checked, planned }: OldItem) {
  const { key, amounts, bought = checked ? amounts : undefined, removed } = planned!
  return bought ? [{ key: toKey(key), bought: toBought(bought), ...(removed && { removed }) }] : []
}

/** Turns a file of version 2 into the content of one of version 3. The result still has to be checked. */
export function fromVersion2(data: object): unknown {
  try {
    const { staples = [], sections = [], ...file } = data as OldLibrary
    const recipes = new Map(file.recipes.map((recipe) => [recipe.id, recipe]))
    const inCollection = <T extends { collectionId?: string }>(item: T) => ({ ...item, collectionId: item.collectionId ?? SAVED.id })
    const content = ({ title, recipeId, servings }: OldMeal | OldPlanMeal) =>
      recipeId === undefined ? { kind: 'text', title } : { kind: 'recipe', recipeId, name: title ?? recipes.get(recipeId)?.name ?? '', servings }
    const choices = new Map<string, object>()
    for (const { key, staple } of staples) choices.set(key, { key, isStaple: staple })
    for (const { key, section } of sections) choices.set(key, { ...choices.get(key), key, section })
    const collections = file.collections ?? []
    return {
      ...file,
      version: 3,
      recipes: file.recipes.map((recipe) => ({ ...inCollection(recipe), ingredients: recipe.ingredients.map(withShop) })),
      collections: collections.some(({ id }) => id === SAVED.id) ? collections : [SAVED, ...collections],
      plans: file.plans.map((plan) => ({ ...inCollection(plan), meals: plan.meals.map((meal) => ({ ...content(meal), day: meal.day, slot: meal.slot })) })),
      weeks: file.weeks?.map(({ start, meals, items }) => ({
        start,
        meals: meals.map((meal) => ({
          ...content({ ...meal, servings: meal.servings ?? recipes.get(meal.recipeId ?? '')?.servings ?? 1 }),
          // Ids named a place, except in "other". A meal now keeps its id when it moves.
          id: meal.slot === 'other' ? meal.id : crypto.randomUUID(),
          date: meal.date, slot: meal.slot, order: meal.order,
        })),
        purchases: items.flatMap(toPurchase),
      })),
      typedItems: file.typedItems?.map(({ id, name, checked, createdAt }) => ({ id, text: name, checked, createdAt })),
      choices: file.weeks && [...choices.values()],
    }
  } catch {
    // The file lacks something. The check of what comes back finds that.
    return undefined
  }
}
