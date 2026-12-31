import { placeKey } from '../domain/collection'
import { toDay } from '../domain/dates'
import type { HomeItem } from '../domain/home'
import type { Library } from '../domain/libraryFile'
import { withNames } from '../domain/meal'
import { liveMeals, recipesOf, type Plan } from '../domain/plan'
import { ingredientIds, type Recipe } from '../domain/recipe'
import { toWeeks } from '../domain/weekImport'
import { db } from './db'

export interface LibraryFile {
  filename: string
  library: Library
}

/** The text of a file. */
export const toBlob = (library: Library): Blob => new Blob([JSON.stringify(library, null, 2)], { type: 'application/json' })

/** "Crème Brûlée (Plan 2)" is "creme-brulee-plan-2". */
function toFilename(kind: string, name: string): string {
  const words = name.normalize('NFKD').replace(/\p{M}|['’]/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  return `${[kind, ...words].join('-').slice(0, 80).replace(/-$/, '')}.json`
}

/** An import refuses two plans with one name in a collection, which can exist when two devices add them at the same time. */
function withOwnNames(plans: Plan[]): Plan[] {
  const taken = new Set<string>()
  return plans.map((plan) => {
    let name = plan.name
    for (let count = 2; taken.has(placeKey({ ...plan, name })); count++) name = `${plan.name} (${count})`
    taken.add(placeKey({ ...plan, name }))
    return { ...plan, name }
  })
}

interface Choice {
  filename: string
  recipes: Iterable<Recipe>
  plans: Plan[]
  /** All ingredients and collections, and not only those that are in use, with the weeks, shopping lists and food at home. */
  all?: boolean
}

/** What is at home, of ingredients that are in the file too. */
async function readHome(): Promise<HomeItem[]> {
  const ids = new Set(await db.ingredients.toCollection().primaryKeys())
  return (await db.home.toArray()).filter(({ ingredientId }) => ids.has(ingredientId))
}

const makeFile = (choose: (recipes: Recipe[], plans: Plan[]) => Choice | null): Promise<LibraryFile | null> =>
  db.transaction('r', db.tables, async () => {
    const all = await db.recipes.toArray()
    const choice = choose(all, await db.plans.toArray())
    if (!choice) return null
    const recipes = [...choice.recipes]
    const names = new Map(all.map(({ id, name }) => [id, name]))
    const plans = withOwnNames(choice.plans).map((plan) => ({ ...plan, meals: withNames(liveMeals(plan, names), names) }))
    const pictures = (await db.recipeImages.bulkGet(recipes.map(({ id }) => id))).flatMap((picture) => picture ?? [])
    const used = new Set(recipes.flatMap((recipe) => [...ingredientIds(recipe)]))
    return {
      filename: choice.filename,
      library: {
        format: 'meal-planner-library',
        version: 3,
        ingredients: (await db.ingredients.toArray()).filter(({ id }) => choice.all || used.has(id)),
        recipes,
        images: Object.fromEntries(pictures.map(({ recipeId, src }) => [recipeId, src])),
        collections: (await db.collections.toArray()).filter(({ id }) => choice.all || [...plans, ...recipes].some(({ collectionId }) => collectionId === id)),
        plans,
        ...(choice.all && {
          weeks: toWeeks(withNames(await db.meals.toArray(), names), (await db.purchases.toArray()).map(({ id: _, ...purchase }) => purchase), await db.ownAmounts.toArray()),
          typedItems: await db.typedItems.toArray(),
          choices: await db.choices.toArray(),
          home: await readHome(),
        }),
      },
    }
  })

/** One recipe. Null when it no longer exists. */
export const exportRecipe = (id: string) =>
  makeFile((recipes) => {
    const recipe = recipes.find((other) => other.id === id)
    return recipe ? { filename: toFilename('recipe', recipe.name), recipes: [recipe], plans: [] } : null
  })

/** A plan, with every recipe that it needs. Null when it no longer exists. */
export const exportPlan = (id: string) =>
  makeFile((recipes, plans) => {
    const plan = plans.find((other) => other.id === id)
    return plan ? { filename: toFilename('plan', plan.name), recipes: recipesOf(plan, recipes), plans: [plan] } : null
  })

/** A collection, with its plans and recipes, and the recipes from elsewhere that its plans need. Null when it no longer exists. */
export async function exportCollection(id: string): Promise<LibraryFile | null> {
  const collection = await db.collections.get(id)
  if (!collection) return null
  return makeFile((recipes, all) => {
    const plans = all.filter((plan) => plan.collectionId === id)
    const own = recipes.filter((recipe) => recipe.collectionId === id)
    return { filename: toFilename('collection', collection.name), recipes: new Set([...own, ...plans.flatMap((plan) => [...recipesOf(plan, recipes)])]), plans }
  })
}

/** Whether there is anything to export. */
export const hasContent = async (): Promise<boolean> =>
  (await Promise.all([db.recipes, db.plans, db.meals, db.typedItems, db.home].map((table) => table.count()))).some((count) => count > 0)

/** All recipes, plans, collections and ingredients, with all weeks, shopping lists and food at home. */
export const exportEverything = () =>
  makeFile((recipes, plans) => ({ filename: `meal-planner-${toDay(new Date())}.json`, recipes, plans, all: true }))
