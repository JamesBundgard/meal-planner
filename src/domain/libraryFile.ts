import * as v from 'valibot'
import { CollectionSchema, placeKey } from './collection'
import { addDays, DaySchema, weekStart } from './dates'
import { HomeItemSchema } from './home'
import { IngredientSchema } from './ingredient'
import { keyText, type ItemKey } from './itemKey'
import { checkPlaces, MealSchema } from './meal'
import { nameKey } from './names'
import { cleanNutrition } from './nutrition'
import { PlanSchema } from './plan'
import { findProblem, ingredientIds, RecipeSchema } from './recipe'
import { ItemChoiceSchema, OwnAmountSchema, PurchaseSchema, TypedItemSchema } from './shoppingList'
import { cleanTags } from './tags'
import { UserError } from './userError'
import { fromVersion2 } from './version2'

const isUnique = (values: string[]) => new Set(values).size === values.length
const hasOwnKeys = (list: { key: ItemKey }[]) => isUnique(list.map(({ key }) => keyText(key)))

/** A week's meals, with what was bought for them. They belong together: ticks only make sense with their meals. */
export const WeekSchema = v.pipe(
  v.object({
    /** Its Monday. */
    start: v.pipe(DaySchema, v.check((day) => weekStart(day) === day)),
    meals: v.array(MealSchema),
    purchases: v.pipe(v.array(PurchaseSchema), v.check((list) => hasOwnKeys(list))),
    /** Amounts that people chose in place of what the meals need. */
    ownAmounts: v.optional(v.pipe(v.array(OwnAmountSchema), v.check((list) => hasOwnKeys(list)))),
  }),
  v.check(({ start, meals }) => meals.every(({ date }) => date >= start && date <= addDays(start, 6))),
)
export type Week = v.InferOutput<typeof WeekSchema>

/** The JSON file format for recipes, their pictures and plans. An export of everything also has the weeks, shopping lists and food at home. */
export const LibrarySchema = v.object({
  format: v.literal('meal-planner-library'),
  version: v.literal(3),
  /** All that the recipes refer to. */
  ingredients: v.array(IngredientSchema),
  recipes: v.array(RecipeSchema),
  /** Pictures as data:image/ URLs, by recipe id. */
  images: v.record(v.string(), v.pipe(v.string(), v.startsWith('data:image/'))),
  /** All that the recipes and plans refer to. */
  collections: v.array(CollectionSchema),
  plans: v.array(PlanSchema),
  /** Only in an export of everything, like the rest below. */
  weeks: v.optional(v.array(WeekSchema)),
  typedItems: v.optional(v.array(TypedItemSchema)),
  choices: v.optional(v.array(ItemChoiceSchema)),
  /** The food at home. Missing in files from before it could be stored. */
  home: v.optional(v.array(HomeItemSchema)),
})
export type Library = v.InferOutput<typeof LibrarySchema>

const NOT_A_LIBRARY = 'This is not a meal planner library file.'

function readJson(text: string): { format?: unknown; version?: unknown; recipes?: unknown } {
  try {
    const data = JSON.parse(text) as { format?: unknown } | null
    if (data?.format === 'meal-planner-library') return data
  } catch {
    // Not JSON, so not a library either.
  }
  throw new UserError(NOT_A_LIBRARY)
}

/** What is wrong with the values of a recipe, for people. Undefined when it has other problems or none. */
function findRecipeProblem(recipes: unknown): string | undefined {
  if (!Array.isArray(recipes)) return undefined
  return recipes.map((recipe: unknown) => (typeof recipe === 'object' && recipe !== null && 'id' in recipe ? findProblem(recipe) : undefined)).find(Boolean)
}

/** What is wrong with how the parts of a file fit together, for people. Undefined when nothing is. */
function findMismatch({ ingredients, recipes, collections, plans, weeks = [], home = [] }: Library): string | undefined {
  const findRepeat = (values: string[]) => values.find((value, index) => values.indexOf(value) !== index)
  const twice = findRepeat(recipes.map(({ id }) => id)) ?? findRepeat(collections.map(({ id }) => id)) ?? findRepeat(collections.map(({ name }) => nameKey(name)))
  if (twice !== undefined) return `The file uses “${twice}” for two recipes or two collections.`
  const homeless = [...plans, ...recipes].find(({ collectionId }) => !collections.some(({ id }) => id === collectionId))
  if (homeless) return `“${homeless.name}” is in “${homeless.collectionId}”, which is not in the file.`
  const places = plans.map(placeKey)
  const repeated = plans.find((_, index) => places.indexOf(places[index]!) !== index)
  if (repeated) return `The file has two plans called “${repeated.name}” in one collection.`
  const ids = new Set(ingredients.map(({ id }) => id))
  if (ids.size < ingredients.length) return 'The file uses one id for two ingredients.'
  const lost = recipes.find((recipe) => [...ingredientIds(recipe)].some((id) => !ids.has(id)))
  if (lost) return `The recipe “${lost.name}” uses an ingredient that is not in the file.`
  if (home.some(({ ingredientId }) => !ids.has(ingredientId))) return 'The food at home has an ingredient that is not in the file.'
  if (!isUnique(home.map(({ ingredientId }) => ingredientId))) return 'The file has one ingredient twice in the food at home.'
  if (!isUnique(weeks.map(({ start }) => start)) || !isUnique(weeks.flatMap(({ meals }) => meals.map(({ id }) => id)))) return NOT_A_LIBRARY
  for (const { meals } of weeks) checkPlaces(meals)
  return undefined
}

/** Reads a library file. Throws a UserError when the text is not one. */
export function parseLibrary(text: string): Library {
  const data = readJson(text)
  if (data.version === 1) throw new UserError('This file has the old format (version 1), from before the ingredient list. The app no longer supports it.')
  if (typeof data.version === 'number' && data.version > 3) throw new UserError('This file is from a newer version of the app. Reload the app and try again.')
  const parsed = v.safeParse(LibrarySchema, data.version === 2 ? fromVersion2(data) : data)
  const problem = findRecipeProblem(parsed.success ? parsed.output.recipes : data.recipes) ?? (parsed.success ? findMismatch(parsed.output) : NOT_A_LIBRARY)
  if (problem !== undefined || !parsed.success) throw new UserError(problem ?? NOT_A_LIBRARY)
  return { ...parsed.output, recipes: parsed.output.recipes.map((recipe) => ({ ...recipe, tags: cleanTags(recipe.tags), nutrition: cleanNutrition(recipe.nutrition) })) }
}
