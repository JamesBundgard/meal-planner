import * as v from 'valibot'
import { DaySchema, weekStart } from './dates'
import { FilledText } from './names'
import { UserError } from './userError'

/** The first three hold one meal each. "Other" holds any number, such as sides, desserts or a dish for one person. */
export const SLOTS = ['breakfast', 'lunch', 'dinner', 'other'] as const
export type Slot = (typeof SLOTS)[number]

export const Servings = v.pipe(v.number(), v.gtValue(0))

/** A recipe or typed text, such as "leftovers", with where it goes. */
export const mealSchema = <S extends typeof Servings | v.OptionalSchema<typeof Servings, undefined>, const Place extends v.ObjectEntries>(servings: S, place: Place) =>
  v.variant('kind', [
    v.object({
      kind: v.literal('recipe'),
      recipeId: v.pipe(v.string(), v.minLength(1)),
      /** The recipe's name when the meal was made. Only used once the recipe is deleted, which writes its last name here. */
      name: v.string(),
      servings,
      ...place,
    }),
    v.object({ kind: v.literal('text'), title: FilledText, ...place }),
  ])

const _ContentSchema = mealSchema(Servings, {})
export type MealContent = v.InferOutput<typeof _ContentSchema>
/** The same, but the servings can be missing. */
export type PlanContent = MealContent | (Omit<Extract<MealContent, { kind: 'recipe' }>, 'servings'> & { servings?: number })

export const MealSchema = mealSchema(Servings, {
  /** Stays the same when the meal moves. */
  id: v.pipe(v.string(), v.minLength(1)),
  /** Local date as YYYY-MM-DD. */
  date: DaySchema,
  slot: v.picklist(SLOTS),
  /** Place among the other meals of the day. Only in "other". */
  order: v.optional(v.number()),
})
export type Meal = v.InferOutput<typeof MealSchema>

export interface Place {
  date: string
  slot: Slot
}

/** Names a place, for lists of places. */
export const placeId = ({ date, slot }: Place): string => `${date}:${slot}`

export const titleOf = (meal: PlanContent): string => (meal.kind === 'recipe' ? meal.name : meal.title)

/** A meal of a recipe, for as many servings as it says itself unless others are given. */
export const ofRecipe = (recipe: { id: string; name: string; servings: number }, servings = recipe.servings): MealContent =>
  ({ kind: 'recipe', recipeId: recipe.id, name: recipe.name, servings })

/** A meal without where and when it is. */
export const contentOf = (meal: MealContent): MealContent =>
  meal.kind === 'recipe' ? { kind: 'recipe', recipeId: meal.recipeId, name: meal.name, servings: meal.servings } : { kind: 'text', title: meal.title }

/** The same for meals that are the same choice. The name of a recipe doesn't matter. */
export const contentKey = (meal: PlanContent): string =>
  JSON.stringify(meal.kind === 'recipe' ? ['recipe', meal.recipeId, meal.servings ?? null] : ['text', meal.title])

/** By day, slot and then the order that people put them in. */
export const inOrder = (a: Meal, b: Meal): number =>
  a.date.localeCompare(b.date) || SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot) || (a.order ?? 0) - (b.order ?? 0)

export const isAt = ({ date, slot }: Place) => (meal: Place): boolean => meal.date === date && meal.slot === slot

/** The same meals with the present names of their recipes. */
export const withNames = <T extends PlanContent>(meals: T[], names: ReadonlyMap<string, string>): T[] =>
  meals.map((meal) => (meal.kind === 'recipe' ? { ...meal, name: names.get(meal.recipeId) ?? meal.name } : meal))

/** Throws when a day has two breakfasts, lunches or dinners. */
export function checkPlaces(meals: Place[]): void {
  const seen = new Set<string>()
  for (const { date, slot } of meals) {
    if (slot === 'other') continue
    const place = `${date} ${slot}`
    if (seen.has(place)) throw new UserError(`${date} already has a ${slot}.`)
    seen.add(place)
  }
}

/** The order of a meal that comes last among the other meals of a day. */
const lastOrder = (meals: Meal[], date: string) => Math.max(0, ...meals.filter(isAt({ date, slot: 'other' })).map(({ order }) => order ?? 0)) + 1

const placed = (meal: MealContent & { id: string }, { date, slot }: Place, order?: number): Meal =>
  ({ ...contentOf(meal), id: meal.id, date, slot, ...(slot === 'other' && order !== undefined && { order }) })

/** What to store and to delete. */
export interface MealChanges {
  put: Meal[]
  remove: string[]
}

/** Puts a new meal in a place. It replaces the meal that is there, except in "other", which it adds to. `meals` has all of that day. */
export function addMeal(meals: Meal[], content: MealContent, place: Place, id: string = crypto.randomUUID()): MealChanges {
  return {
    put: [placed({ ...content, id }, place, lastOrder(meals, place.date))],
    remove: place.slot === 'other' ? [] : meals.filter(isAt(place)).map((meal) => meal.id),
  }
}

/** Another meal in the same place, also among the other meals of the day. It keeps the id. */
export const withContent = (meal: Meal, content: MealContent): Meal => placed({ ...content, id: meal.id }, meal, meal.order)

/**
 * Moves a meal. If the new place is taken, the two meals swap. In "other" a meal comes last and replaces nothing, also
 * when it was there already. `meals` has all of both days.
 */
export function moveMeal(meals: Meal[], id: string, to: Place): MealChanges {
  const meal = meals.find((other) => other.id === id)
  if (!meal || (to.slot !== 'other' && isAt(to)(meal))) return { put: [], remove: [] }
  const other = to.slot === 'other' ? undefined : meals.find(isAt(to))
  return { put: [placed(meal, to, lastOrder(meals, to.date)), ...(other ? [placed(other, meal, meal.order)] : [])], remove: [] }
}

/** Meals by the Monday of their week. */
export function byWeek(meals: Meal[]): Map<string, Meal[]> {
  const weeks = new Map<string, Meal[]>()
  for (const meal of meals) {
    const start = weekStart(meal.date)
    weeks.set(start, [...(weeks.get(start) ?? []), meal])
  }
  return weeks
}
