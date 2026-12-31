import * as v from 'valibot'

/** What a recipe can say about its nutrition, in the order that people see it. */
export const NUTRIENTS = [
  { id: 'calories', label: 'Calories', unit: 'kcal' },
  { id: 'totalFat', label: 'Total fat', unit: 'g' },
  { id: 'saturatedFat', label: 'Saturated fat', unit: 'g' },
  { id: 'cholesterol', label: 'Cholesterol', unit: 'mg' },
  { id: 'sodium', label: 'Sodium', unit: 'mg' },
  { id: 'totalCarbs', label: 'Total carbs', unit: 'g' },
  { id: 'fiber', label: 'Fiber', unit: 'g' },
  { id: 'sugars', label: 'Sugars', unit: 'g' },
  { id: 'protein', label: 'Protein', unit: 'g' },
] as const

const Value = v.optional(v.number())

/** Per serving, whatever the servings are. A value that is not known is left out, because 0 means that there is none of it. */
export const NutritionSchema = v.object({
  calories: Value,
  totalFat: Value,
  saturatedFat: Value,
  cholesterol: Value,
  sodium: Value,
  totalCarbs: Value,
  fiber: Value,
  sugars: Value,
  protein: Value,
})
export type Nutrition = v.InferOutput<typeof NutritionSchema>
export type NutrientId = (typeof NUTRIENTS)[number]['id']

/** Only the values that are known. Undefined when none is. A field of a form that is empty has '' as its value. */
export function cleanNutrition(values: { [Id in NutrientId]?: number | '' } = {}): Nutrition | undefined {
  const known = NUTRIENTS.flatMap(({ id }) => {
    const value = values[id]
    return value === undefined || value === '' ? [] : [[id, value] as const]
  })
  return known.length ? Object.fromEntries(known) : undefined
}

/**
 * The calories of all servings of a meal together. Undefined when they are not known. That goes for a recipe that counts
 * batches too: its nutrition is per serving, and nothing says how many servings a batch has.
 */
export function totalCalories({ nutrition, makes }: { nutrition?: Nutrition; makes?: string }, servings: number): number | undefined {
  return nutrition?.calories === undefined || makes ? undefined : Math.round(nutrition.calories * servings)
}

/** What is wrong with the nutrition of a recipe, for people. Undefined when nothing is. */
export function findNutritionProblem(nutrition: unknown, recipe: string): string | undefined {
  if (nutrition === undefined) return undefined
  if (typeof nutrition !== 'object' || nutrition === null || Array.isArray(nutrition)) return `The nutrition of “${recipe}” can't be read.`
  const values = nutrition as Record<string, unknown>
  const wrong = NUTRIENTS.find(({ id }) => values[id] !== undefined && !(typeof values[id] === 'number' && Number.isFinite(values[id]) && values[id] >= 0))
  return wrong && `${wrong.label} in the nutrition of “${recipe}” must be a number, 0 or more.`
}
